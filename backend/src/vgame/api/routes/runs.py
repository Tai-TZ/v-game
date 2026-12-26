"""Runs: validate a player graph, run it in the background, stream its events over SSE."""

import asyncio
import json
import logging
import math
from collections.abc import AsyncIterator, Sequence
from contextlib import suppress
from functools import partial
from typing import Annotated, Final

from fastapi import APIRouter, Depends, Header, HTTPException, Path, Query, Request, status
from fastapi.responses import JSONResponse, StreamingResponse

from vgame import class_code as class_codes
from vgame.api.engine import EngineServices, get_engine, is_desk
from vgame.api.routes.levels import LEVEL_NOT_FOUND, load_open_level
from vgame.content.models import SLUG_PATTERN
from vgame.engine.blocks import EngineDeps
from vgame.engine.budget import RunBudget
from vgame.engine.compiler import compile_graph
from vgame.engine.constants import MAX_PAYLOAD_BYTES, RUN_DEADLINE_S
from vgame.engine.grading import LevelEvaluator, public_cases
from vgame.engine.graph import graph_hash
from vgame.engine.guard_scores import load_guard_scores
from vgame.engine.index import IndexNotBuiltError, IndexStaleError
from vgame.engine.run_store import IdempotencyConflictError, RunBusyError
from vgame.engine.runtime import CANCELLED_VI, Evaluator, precheck, run_level
from vgame.engine.types import (
    EngineError,
    EngineEvent,
    LLMNotConfiguredError,
    PublicCase,
    RunFailedEvent,
    RunFinishedEvent,
    RunReport,
    RunScope,
)
from vgame.engine.validator import validate
from vgame.engine.watchtower import WatchtowerEvaluator

logger = logging.getLogger(__name__)

RUN_ID_PATTERN: Final = r"^[0-9a-f]{32}$"
# 16+ chars: a short guessable key must not hand out another player's run.
IDEMPOTENCY_PATTERN: Final = r"^[A-Za-z0-9_-]{16,64}$"
RUN_NOT_FOUND: Final = "Không tìm thấy lượt chạy."
RUN_ALREADY_ENDED: Final = "Lượt chạy này đã kết thúc."
CASE_PATTERN: Final = r"^[a-z0-9-]{1,40}$"
VARIANT_CASE_VI: Final = "Câu biến thể phải là một ca ôn của chính màn này."
CASE_WITHOUT_VARIANT_VI: Final = "Chỉ lượt câu biến thể (scope=bien_the) mới nhận tham số case."
RESERVE_EMPTY_VI: Final = (
    "Quỹ chung của lớp hôm nay đã hết nên chưa chạy được câu biến thể. Quỹ hồi lại lúc 07:00."
)
GRAPH_INVALID: Final = "Đồ thị chưa chạy được. Sửa các lỗi bên dưới rồi thử lại."
JSON_ONLY: Final = "Chỉ nhận đồ thị dạng JSON (Content-Type: application/json)."
# Idle seconds before an SSE comment line: one LLM step can stay silent for up to 20 s, longer
# than some proxies keep an idle stream open.
HEARTBEAT_S: Final = 15.0

router = APIRouter(prefix="/runs", tags=["runs"])


async def read_capped(request: Request) -> bytes:
    """At most MAX_PAYLOAD_BYTES + 1 bytes: enough for the validator to report P01."""
    body = bytearray()
    async for chunk in request.stream():
        body += chunk
        if len(body) > MAX_PAYLOAD_BYTES:
            break
    return bytes(body)


def _error(
    status_code: int,
    message_vi: str,
    headers: dict[str, str] | None = None,
    **extra: object,
) -> JSONResponse:
    return JSONResponse({"detail": message_vi, **extra}, status_code=status_code, headers=headers)


@router.post(
    "",
    status_code=status.HTTP_202_ACCEPTED,
    responses={
        status.HTTP_403_FORBIDDEN: {"description": " / ".join(class_codes.REFUSED_VI.values())},
        status.HTTP_404_NOT_FOUND: {"description": LEVEL_NOT_FOUND},
        status.HTTP_415_UNSUPPORTED_MEDIA_TYPE: {"description": JSON_ONLY},
        status.HTTP_422_UNPROCESSABLE_CONTENT: {"description": "Mọi lỗi của đồ thị, gom lại."},
        status.HTTP_409_CONFLICT: {"description": IdempotencyConflictError.message_vi},
        status.HTTP_429_TOO_MANY_REQUESTS: {"description": RunBusyError.message_vi},
        status.HTTP_503_SERVICE_UNAVAILABLE: {"description": "Chưa cấu hình LLM hoặc index."},
    },
)
async def create_run(
    request: Request,
    level: Annotated[str, Query(pattern=SLUG_PATTERN)],
    engine: Annotated[EngineServices, Depends(get_engine)],
    idempotency_key: Annotated[str | None, Header(pattern=IDEMPOTENCY_PATTERN)] = None,
    class_code: Annotated[str | None, Header(max_length=class_codes.MAX_TYPED)] = None,
    scope: RunScope | None = None,
    case: Annotated[str | None, Query(pattern=CASE_PATTERN)] = None,
) -> JSONResponse:
    """Body: the graph JSON (Part 3 §3.4). Returns ``run_id`` and info-level issues.
    ``scope=mau`` runs the level's 3 visible cases only and scores no stars (N2).
    ``scope=bien_the&case=<id>`` runs one review case of the level after hint 3, no stars, and
    draws one call from the class reserve R (N16, L1 §11)."""
    # JSON only: a cross-site form post cannot burn the LLM budget without a CORS preflight.
    if request.headers.get("content-type", "").split(";")[0].strip() != "application/json":
        return _error(status.HTTP_415_UNSUPPORTED_MEDIA_TYPE, JSON_ONLY)
    # Every scope, a run whose answers are all stored too: it still holds the run slot. Before the
    # level and the body are read, so a stranger's request costs the server next to nothing.
    if (refused := class_codes.refusal(engine.class_code, class_code)) is not None:
        return _error(status.HTTP_403_FORBIDDEN, class_codes.REFUSED_VI[refused], code=refused)
    try:
        spec_level = load_open_level(level)
    except KeyError:
        return _error(status.HTTP_404_NOT_FOUND, LEVEL_NOT_FOUND)

    # The Watchtower desk has no index, no gold and no review case (watchtower.md §3).
    desk = is_desk(spec_level)
    spec = None if desk else engine.spec(spec_level.id)
    if case is not None and scope != "bien_the":
        return _error(
            status.HTTP_422_UNPROCESSABLE_CONTENT,
            CASE_WITHOUT_VARIANT_VI,
            code="case_without_variant",
        )
    variant = None
    if scope == "bien_the":
        # Only a review case of this level: anything else would run a hidden or trap case one at
        # a time, a scoreboard for the secret set.
        variant = (
            None
            if spec is None
            else next((c for c in spec.cases if c.id == case and c.role == "review"), None)
        )
        if variant is None:
            return _error(
                status.HTTP_422_UNPROCESSABLE_CONTENT, VARIANT_CASE_VI, code="case_not_variant"
            )

    graph, issues = validate(await read_capped(request), spec_level)
    if graph is None:
        return _error(status.HTTP_422_UNPROCESSABLE_CONTENT, GRAPH_INVALID, issues=issues)

    if engine.llm is None:
        return _error(
            status.HTTP_503_SERVICE_UNAVAILABLE,
            LLMNotConfiguredError.message_vi,
            code="llm_not_configured",
        )
    # The evaluator and the cases are built here, before the run starts: building them has no
    # side effect, and each branch narrows what it needs (no index for the desk).
    evaluator: Evaluator
    if desk:
        cases = engine.level_cases(spec_level)
        orders = spec_level.order_book()
        deps = EngineDeps(
            None,
            engine.llm,
            None,
            RunBudget(),
            guard_scores=load_guard_scores(spec_level.id, cases),
            orders=orders,
        )
        evaluator = WatchtowerEvaluator(engine.watch_spec(spec_level.id), spec_level.rules, orders)
    else:
        if engine.store is None:
            if engine.index_stale:
                return _error(
                    status.HTTP_503_SERVICE_UNAVAILABLE,
                    IndexStaleError.message_vi,
                    code="index_stale",
                )
            return _error(
                status.HTTP_503_SERVICE_UNAVAILABLE,
                IndexNotBuiltError.message_vi,
                code="index_missing",
            )
        library = engine.spec(spec_level.id)
        cases = public_cases(library)
        deps = EngineDeps(engine.store, engine.llm, engine.reranker, RunBudget())
        evaluator = LevelEvaluator(library, spec_level.rules, engine.store)
    try:
        compiled = compile_graph(graph, spec_level, deps)
    except EngineError as exc:  # a chunker variant missing from the built index
        return _error(status.HTTP_503_SERVICE_UNAVAILABLE, exc.message_vi, code="index_missing")
    if (failure := precheck(compiled, deps)) is not None:  # e.g. rerank model not downloaded
        return _error(status.HTTP_503_SERVICE_UNAVAILABLE, failure[1], code=failure[0])

    # Refused before anything starts, so an empty reserve never leaves a run half begun.
    if variant is not None and engine.reserve.exhausted:
        return _error(status.HTTP_409_CONFLICT, RESERVE_EMPTY_VI, code="reserve_empty")
    try:
        # The scope and case are part of the request: one key never serves two kinds of run.
        request_hash = f"{scope or 'sao'}:{case or ''}:{graph_hash(graph)}"
        run_id, is_new = engine.runs.start(spec_level.id, idempotency_key, request_hash)
    except IdempotencyConflictError as exc:
        return _error(status.HTTP_409_CONFLICT, exc.message_vi)
    except RunBusyError as exc:
        # The run in progress ends by its deadline at the latest; the client words the wait.
        retry = {"Retry-After": str(math.ceil(RUN_DEADLINE_S))}
        return _error(status.HTTP_429_TOO_MANY_REQUESTS, exc.message_vi, retry)
    if is_new:
        if variant is not None:
            # ponytail: no login before T2, so whoever may run can draw R down, as with refunds
            # (quota.py); the hard ceiling stays DailyCap. One call, held from the start so that
            # two runs at once never overspend R; _finish hands it back when none was made.
            engine.reserve.take(1)
            cases = [PublicCase(variant.id, variant.role, variant.vai, variant.question)]
        # A desk diagnosis line is built only from labels the client already has (no gold Điều),
        # and W1's lesson sits on its trap cases: nothing to redact there.
        secret = frozenset() if desk else frozenset(c.id for c in cases if c.role != "visible")
        task = asyncio.create_task(
            run_level(
                run_id,
                compiled,
                cases,
                deps,
                evaluator,
                partial(_emit, engine, run_id, secret),
                scope,
            )
        )
        engine.tasks[run_id] = task
        task.add_done_callback(lambda t: _finish(engine, run_id, t, variant is not None))
    return JSONResponse(
        {"run_id": run_id, "created": is_new, "issues": issues},
        status_code=status.HTTP_202_ACCEPTED if is_new else status.HTTP_200_OK,
    )


def _emit(engine: EngineServices, run_id: str, secret: frozenset[str], event: EngineEvent) -> None:
    """The client boundary, and the one place the replayed log is written. The engine keeps the
    full report on purpose -- the recorder and the level e2e tests read its hidden-case flags --
    so redaction belongs here rather than in run_level."""
    engine.runs.append(run_id, _without_secret_gold(event, secret) if secret else event)


def _without_secret_gold(event: EngineEvent, secret: frozenset[str]) -> EngineEvent:
    """§3.7 reveals gold for the sample cases only. A hidden case's rank table is a retrieval
    scoreboard the player would tune top_k against instead of reasoning about the secret set, and
    a diagnosis template interpolates that case's own gold Điều. Run-level diagnosis (case None)
    is about the bench, not a case, so it stays."""
    if event["type"] != "run.finished":
        return event
    report = event["report"]
    kept: RunReport = {
        "gold": {k: v for k, v in report["gold"].items() if k not in secret},
        "diagnosis": [d for d in report["diagnosis"] if d["case"] not in secret],
    }
    shown: RunFinishedEvent = {**event, "report": kept}
    return shown


def fresh_calls(events: Sequence[EngineEvent]) -> int:
    """The answers a run got from the model itself: one from the replay cache costs no quota
    (daily-shift §3.1)."""
    return sum(
        not fact["replayed"]
        for e in events
        if e["type"] == "step.finished"
        for fact in e["facts"]
        if fact["kind"] == "llm"
    )


def _finish(
    engine: EngineServices, run_id: str, task: asyncio.Task[None], from_reserve: bool
) -> None:
    """A task cancelled before its first step never emits; close its log so it stops counting
    against the concurrent-run cap and SSE readers are released."""
    engine.tasks.pop(run_id, None)
    if not task.cancelled() and (exc := task.exception()) is not None:
        logger.error("run %s crashed: %s", run_id, type(exc).__name__)
    failed: RunFailedEvent = {
        "type": "run.failed",
        "run": run_id,
        "code": "cancelled",
        "message_vi": CANCELLED_VI,
    }
    with suppress(ValueError):  # already ended with run.finished/run.failed (the normal path)
        engine.runs.append(run_id, failed)
    if from_reserve and fresh_calls(engine.runs.events(run_id)) == 0:
        engine.reserve.give_back(1)


@router.get(
    "/{run_id}/events", responses={status.HTTP_404_NOT_FOUND: {"description": RUN_NOT_FOUND}}
)
async def run_events(
    run_id: Annotated[str, Path(pattern=RUN_ID_PATTERN)],
    engine: Annotated[EngineServices, Depends(get_engine)],
    last_event_id: Annotated[int | None, Header(ge=0)] = None,
) -> StreamingResponse:
    """SSE: ``id: <seq>``, ``event: <type>``, ``data: <json>``. Reconnecting with
    ``Last-Event-ID: n`` replays every event after n, then follows live until the run ends."""
    try:
        events = engine.runs.subscribe(run_id, last_event_id)
    except KeyError:
        raise HTTPException(status.HTTP_404_NOT_FOUND, RUN_NOT_FOUND) from None

    return StreamingResponse(
        _sse(events),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-store", "X-Accel-Buffering": "no"},
    )


async def _sse(events: AsyncIterator[tuple[int, EngineEvent]]) -> AsyncIterator[str]:
    """SSE frames, plus a ``: ping`` comment (ignored by EventSource) after HEARTBEAT_S without
    an event. The pending read survives a ping: cancelling it would close the event generator."""
    pending = asyncio.ensure_future(anext(events))
    try:
        while True:
            done, _ = await asyncio.wait({pending}, timeout=HEARTBEAT_S)
            if not done:
                yield ": ping\n\n"
                continue
            try:
                seq, event = pending.result()
            except StopAsyncIteration:
                return
            data = json.dumps(event, ensure_ascii=False)
            yield f"id: {seq}\nevent: {event['type']}\ndata: {data}\n\n"
            pending = asyncio.ensure_future(anext(events))
    finally:
        pending.cancel()


@router.post(
    "/{run_id}/cancel",
    status_code=status.HTTP_202_ACCEPTED,
    responses={status.HTTP_404_NOT_FOUND: {"description": RUN_NOT_FOUND}},
)
async def cancel_run(
    run_id: Annotated[str, Path(pattern=RUN_ID_PATTERN)],
    engine: Annotated[EngineServices, Depends(get_engine)],
) -> dict[str, bool]:
    task = engine.tasks.get(run_id)
    if task is None:
        detail = RUN_ALREADY_ENDED if run_id in engine.runs else RUN_NOT_FOUND
        code = status.HTTP_409_CONFLICT if run_id in engine.runs else status.HTTP_404_NOT_FOUND
        raise HTTPException(code, detail)
    task.cancel()  # runtime emits step.finished(cancelled) for open steps, then run.failed
    return {"cancelled": True}
