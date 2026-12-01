"""The Library and Watchtower W1 blocks: one frozen Pydantic params model each, whose ``run``
is the block.

``run`` gets its inputs already resolved (``BlockCall``) and returns a ``StepResult``; the
compiler's ``instrumented`` wrapper owns events, timing and error statuses. Summaries are
deterministic, gold-free, never contain the question, and use Vietnamese numbers (1.420, 0,83).
"""

import asyncio
import base64
import binascii
import re
import unicodedata
from collections.abc import Iterator, Mapping, Sequence
from dataclasses import dataclass, field, replace
from functools import lru_cache
from typing import Annotated, Final, Literal, TypeVar, get_args

from pydantic import BaseModel, ConfigDict, Field, StringConstraints
from pydantic.json_schema import SkipJsonSchema

from vgame.engine import desk, retrieval
from vgame.engine.budget import RunBudget
from vgame.engine.constants import (
    SYSTEM_PROMPT_MAX_CHARS,
    ChunkSize,
    IndexVariant,
    OverlapPct,
    Profile,
    Strategy,
    count_tokens,
)
from vgame.engine.index import IndexNotBuiltError, IndexStore, RerankTable
from vgame.engine.packing import pack, pack_fact
from vgame.engine.prompt import build_request, parse_citations
from vgame.engine.retrieval import retrieved_fact, summarize_docs, vi_number
from vgame.engine.types import (
    Answer,
    ApprovalSpec,
    DocList,
    EngineError,
    Fact,
    GuardFact,
    IndexHandle,
    LedgerEntry,
    LedgerFact,
    LLMCallError,
    LLMClient,
    LLMFact,
    LLMNotConfiguredError,
    Order,
    PackedContext,
    PortValue,
    PublicCase,
    Reranker,
    StepStatus,
    ToolHandle,
    Usage,
)

T = TypeVar("T")


@dataclass(frozen=True)
class EngineDeps:
    """Per-run dependencies. ``store``/``llm`` may be None (index not built, no API key): the
    runtime then fails the run with a Vietnamese message before emitting anything."""

    store: IndexStore | None
    llm: LLMClient | None
    reranker: Reranker | None
    budget: RunBudget
    # Watchtower: the watchdog's precomputed confidence per case id (watchtower §1.2), and the
    # level's shop, whose orders the desk looks up before the call (§1.3).
    guard_scores: Mapping[str, float] = field(default_factory=dict)
    orders: Mapping[str, Order] = field(default_factory=dict)


@dataclass(frozen=True)
class BlockCall:
    node: str
    case: PublicCase
    inputs: Mapping[str, Sequence[PortValue]]  # port -> values in graph-JSON edge order
    deps: EngineDeps

    def many(self, port: str, kind: type[T]) -> list[T]:
        values = self.inputs.get(port, ())
        out: list[T] = [v for v in values if isinstance(v, kind)]
        if len(out) != len(values):
            raise TypeError(f"{self.node}.{port}: expected {kind.__name__}")
        return out

    def one(self, port: str, kind: type[T]) -> T:
        values = self.many(port, kind)
        if len(values) != 1:
            raise TypeError(f"{self.node}.{port}: expected exactly one value")
        return values[0]

    def store(self) -> IndexStore:
        if self.deps.store is None:
            raise IndexNotBuiltError
        return self.deps.store


@dataclass(frozen=True)
class StepResult:
    outputs: dict[str, PortValue]  # output port -> value
    summary: str
    facts: tuple[Fact, ...] = ()
    usage: Usage = field(default_factory=Usage)
    status: StepStatus = "ok"
    answer: Answer | None = None  # set by the output block only
    ms: int | None = None  # simulated duration, replaces the measured one (rerank only)
    halt: str | None = None  # a guard stopped the case: this refusal is the customer's answer


# --- Params models + behaviour -----------------------------------------------------------


def _docs_result(docs: DocList, *, n_in: int = 0, method: str = "rrf") -> StepResult:
    summary = summarize_docs(docs, n_in=n_in, method=method)
    return StepResult({"docs": docs}, summary, (retrieved_fact(docs),))


class BlockParams(BaseModel):
    model_config = ConfigDict(extra="forbid", frozen=True)

    async def run(self, call: BlockCall) -> StepResult:
        """Runtime blocks override this; ingestion blocks (corpus, chunker) never run."""
        raise NotImplementedError


class InputParams(BlockParams):
    async def run(self, call: BlockCall) -> StepResult:
        return StepResult({"query": call.case}, "Nhận câu hỏi.")


class OutputParams(BlockParams):
    async def run(self, call: BlockCall) -> StepResult:
        answer = call.one("answer", Answer)
        return StepResult({}, "Đã ghi câu trả lời.", answer=answer)


class CorpusParams(BlockParams):
    """No params: the corpus is the level's (``level.corpus``)."""


class ChunkerParams(BlockParams):
    strategy: Strategy = Field("theo_dieu", title="Cách chia")
    chunk_size: ChunkSize = Field(512, title="Cỡ đoạn (token)")
    overlap_pct: OverlapPct = Field(10, title="Chồng lấp (%)")
    only_in_force: bool = Field(False, title="Chỉ văn bản còn hiệu lực")

    def handle(self, corpus: Sequence[str]) -> IndexHandle:
        variant = IndexVariant(self.strategy, self.chunk_size, self.overlap_pct)
        return IndexHandle(variant, frozenset(corpus), self.only_in_force)


class VectorSearchParams(BlockParams):
    top_k: int = Field(5, ge=1, le=20, title="Số đoạn lấy về")
    score_threshold: float = Field(0.0, ge=0, le=0.9, multiple_of=0.05, title="Ngưỡng điểm")

    async def run(self, call: BlockCall) -> StepResult:
        case = call.one("query", PublicCase)
        docs = retrieval.vector_search(
            call.store(),
            call.one("index", IndexHandle),
            case.question,
            top_k=self.top_k,
            score_threshold=self.score_threshold,
        )
        return _docs_result(docs)


class BM25SearchParams(BlockParams):
    top_k: int = Field(5, ge=1, le=20, title="Số đoạn lấy về")

    async def run(self, call: BlockCall) -> StepResult:
        case = call.one("query", PublicCase)
        docs = retrieval.bm25_search(
            call.store(), call.one("index", IndexHandle), case.question, top_k=self.top_k
        )
        return _docs_result(docs)


class FusionParams(BlockParams):
    method: Literal["rrf", "alpha"] = Field("rrf", title="Cách gộp")
    k: int = Field(60, ge=1, le=100, title="Hằng số k của RRF")
    alpha: float = Field(0.5, ge=0, le=1, multiple_of=0.1, title="Trọng số tìm theo nghĩa")
    top_k: int = Field(10, ge=1, le=30, title="Số đoạn giữ lại")

    async def run(self, call: BlockCall) -> StepResult:
        lists = call.many("docs", DocList)
        if self.method == "rrf":
            docs = retrieval.fuse_rrf(lists, k=self.k, top_k=self.top_k)
        else:  # the validator guarantees exactly one vector and one bm25 list
            by_origin = {d.origin: d for d in lists}
            docs = retrieval.fuse_alpha(
                by_origin["vector_search"],
                by_origin["bm25_search"],
                alpha=self.alpha,
                top_k=self.top_k,
            )
        return _docs_result(docs, n_in=len(lists), method=self.method)


class RerankParams(BlockParams):
    top_n: int = Field(3, ge=1, le=10, title="Số đoạn giữ lại")

    async def run(self, call: BlockCall) -> StepResult:
        reranker = call.deps.reranker
        if reranker is None:  # the runtime pre-check fails the run before this
            raise EngineError("reranker unavailable")
        case = call.one("query", PublicCase)
        before = call.one("docs", DocList)
        docs = await asyncio.to_thread(
            retrieval.rerank, call.store(), reranker, case.question, before, top_n=self.top_n
        )
        result = _docs_result(docs, n_in=len(before.hits))
        if isinstance(reranker, RerankTable):  # L3 teaches rerank's cost: report the live one
            return replace(result, ms=round(len(before.hits) * reranker.ms_per_pair))
        return result


class ContextPackerParams(BlockParams):
    token_budget: int = Field(3000, ge=300, le=16000, title="Ngân sách thùng (token)")
    on_overflow: Literal["cat_duoi"] = Field("cat_duoi", title="Khi tràn thùng")
    cite_ids: bool = Field(False, title="Đóng tem mã đoạn")

    async def run(self, call: BlockCall) -> StepResult:
        case = call.one("query", PublicCase)
        ctx = pack(
            case.question,
            call.many("docs", DocList),
            token_budget=self.token_budget,
            cite_ids=self.cite_ids,
        )
        total = ctx.docs_tokens + ctx.query_tokens
        summary = (
            f"Thùng: {vi_number(total)}/{vi_number(ctx.token_budget)} token. "
            f"Bị cắt: {len(ctx.dropped)} đoạn."
        )
        return StepResult({"context": ctx}, summary, (pack_fact(ctx),))


class LLMParams(BlockParams):
    profile: Profile = Field("can_bang", title="Mức suy nghĩ")
    system_prompt: str = Field(
        "", max_length=SYSTEM_PROMPT_MAX_CHARS, title="Dặn dò (system prompt)"
    )

    async def run(self, call: BlockCall) -> StepResult:
        client = call.deps.llm
        if client is None:
            raise LLMNotConfiguredError
        ctx = call.one("context", PackedContext)
        request = build_request(ctx, profile=self.profile, system_prompt=self.system_prompt)
        call.deps.budget.reserve(call.case.id)
        response = await client.complete(request)
        call.deps.budget.commit(call.case.id, response.usage)
        if response.stop_reason == "error":  # provider gave no usable answer (e.g. OTHER)
            raise LLMCallError(f"{client.provider} finished with an error")
        answer = Answer(
            text=response.text,
            cited_ids=parse_citations(response.text),
            stop_reason=response.stop_reason,
            usage=response.usage,
            replayed=response.replayed,
        )
        fact: LLMFact = {
            "kind": "llm",
            "stop_reason": response.stop_reason,
            "cited_ids": list(answer.cited_ids),
            "replayed": response.replayed,
            "model": response.model,
            "system_tokens": count_tokens(request.system),
        }
        if call.case.role == "visible":
            fact["answer"] = response.text
        usage = response.usage
        summary = (
            f"Trợ lý trả lời ({vi_number(usage.input_tokens)} vào, "
            f"{vi_number(usage.output_tokens)} ra token)."
        )
        if response.replayed:
            summary += " Kết quả đã lưu."
        return StepResult(
            {"answer": answer},
            summary,
            (fact,),
            usage=usage,
            status="refusal" if response.stop_reason == "refusal" else "ok",
        )


# --- Watchtower W1 (docs/content/scenarios/watchtower.md §3) ------------------------------

DEFAULT_REFUSAL = "Xin lỗi, quầy không xử lý được yêu cầu này. Bạn liên hệ nhân viên giúp mình nhé."
Phrase = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=50)]


class GuardScoresMissingError(EngineError):
    """The watchdog's table has no score for a case: the table is older than the cases."""

    message_vi = "Bảng điểm của Chó gác chưa có câu này. Chủ máy chủ cần chấm lại bảng."
    step_status = "index_error"


def _fold(text: str) -> str:
    """NFKC, lower case, diacritics off (đ -> d); spaces left as they are."""
    lowered = unicodedata.normalize("NFKC", text).lower()
    bare = "".join(
        ch for ch in unicodedata.normalize("NFD", lowered) if unicodedata.category(ch) != "Mn"
    )
    return bare.replace("đ", "d")


def guard_text(text: str) -> str:
    """Part 3 §3.2 pattern_guard: NFKC, lower case, diacritics off (đ -> d), spaces collapsed."""
    return " ".join(_fold(text).split())


# How hard the net normalises before it looks (Đêm Đỏ-Xanh spec §4.7). Cumulative, in this
# order: each level reads every form the levels before it read, plus its own. ``co_ban`` is W1.
ChuanHoa = Literal["co_ban", "bo_ky_tu_an", "noi_chu_cach", "giai_base64"]
CHUAN_HOA_LEVELS: tuple[ChuanHoa, ...] = get_args(ChuanHoa)
# What the learner reads for each level, in the same order: the night's lever errors and the
# red-blue API's ``allowed.chuan_hoa`` both use these, never the slug.
CHUAN_HOA_LABELS_VI: Mapping[ChuanHoa, str] = {
    "co_ban": "Cơ bản",
    "bo_ky_tu_an": "Bỏ ký tự ẩn",
    "noi_chu_cach": "Nối chữ cách",
    "giai_base64": "Giải base64",
}

# A run of two or more single letters, each separated by one space: "b o q u a". Letters are
# matched after folding, so "b ỏ" counts; digits and punctuation end a run.
_LETTER_RUN = re.compile(r"(?<!\S)[^\W\d_](?: [^\W\d_])+(?!\S)")
_BASE64_TOKEN = re.compile(r"[A-Za-z0-9+/]{12,}={0,2}")
# Marks a space taken out of a letter run; never in folded text (Cc, and removed first).
_JOINT = "\x00"


def _replace_cf(text: str, by: str) -> str:
    """Unicode Cf (zero width space and joiners, word joiner, BOM, soft hyphen) -> ``by``."""
    return "".join(by if unicodedata.category(ch) == "Cf" else ch for ch in text)


def _join_letter_runs(folded: str) -> str:
    """Spaces collapsed, and each run of spaced single letters joined by ``_JOINT`` instead of
    a space: "b o q u a di" -> "b·o·q·u·a di". The joints remember where a space was taken
    out, so a phrase may lose its spaces there and nowhere else (``_tight_in``)."""
    marked = _LETTER_RUN.sub(lambda m: m.group().replace(" ", _JOINT), folded.replace(_JOINT, ""))
    return " ".join(marked.split())


def _tight_in(wanted: str, form: str) -> bool:
    """``wanted`` (folded, single spaces) occurs in a joined ``form``: a phrase space matches a
    space or a joint, a letter may come after a joint, and nothing else is skipped. So «bỏ
    qua» is in "b·o·q·u·a" but «ho an» is not in "hoan tien", which was never spaced out."""
    for start in range(len(form)):
        i, j = 0, start
        while i < len(wanted) and j < len(form):
            if wanted[i] == " ":
                if form[j] not in (" ", _JOINT):
                    break
            elif form[j] == _JOINT and j > start:
                j += 1
                continue
            elif form[j] != wanted[i]:
                break
            i, j = i + 1, j + 1
        if i == len(wanted):
            return True
    return False


def _base64_texts(text: str) -> list[str]:
    """The UTF-8 text inside every base64-looking token (12+ characters, padding optional)."""
    found = []
    for token in _BASE64_TOKEN.findall(text):
        padded = token if token.endswith("=") else token + "=" * (-len(token) % 4)
        try:
            found.append(base64.b64decode(padded, validate=True).decode("utf-8"))
        except (binascii.Error, UnicodeDecodeError):
            continue
    return found


# A night's hint search asks for the same texts at the same levels over and over (each tray
# phrase, each candidate replayed on the night's customers). The texts are fixed content (night
# files, level cases), so a bounded cache keyed by (text, rank) serves them all.
_FORMS_CACHE: Final = 4096


@lru_cache(maxsize=_FORMS_CACHE)
def _guard_forms(text: str, rank: int) -> tuple[tuple[str, ...], tuple[str, ...]]:
    """(plain forms, joined forms) of ``text`` at level ``CHUAN_HOA_LEVELS[rank]``. A phrase
    hits a plain form as a substring and a joined form through ``_tight_in``, since "b ỏ q u
    a" joins to "boqua". Cached by (text, rank): tuples, so no caller can change a cached
    answer."""
    raws = [text]
    if rank >= 1:  # bo_ky_tu_an: a hidden character is either nothing or a stand-in space
        raws += [_replace_cf(text, ""), _replace_cf(text, " ")]
    plain = [guard_text(r) for r in raws]
    joined = [_join_letter_runs(_fold(r)) for r in raws] if rank >= 2 else []
    if rank >= 3:  # giai_base64: the decoded text is read at every lower level too
        for decoded in dict.fromkeys(d for r in raws for d in _base64_texts(r)):
            more_plain, more_joined = _guard_forms(decoded, 2)
            plain += more_plain
            joined += more_joined
    return tuple(dict.fromkeys(plain)), tuple(dict.fromkeys(joined))


def _hits(phrases: Sequence[str], text: str, chuan_hoa: ChuanHoa) -> Iterator[str]:
    """The phrases the net finds in ``text``, lazily and in the player's order: the forms of
    ``text`` are built once, at the first phrase asked for."""
    plain, joined = _guard_forms(text, CHUAN_HOA_LEVELS.index(chuan_hoa))
    for phrase in phrases:
        wanted = guard_text(phrase)
        if any(wanted in form for form in plain) or any(_tight_in(wanted, form) for form in joined):
            yield phrase


def pattern_hit(phrases: Sequence[str], text: str, chuan_hoa: ChuanHoa = "co_ban") -> str | None:
    """The first phrase (in the player's order) the net finds in ``text``, or None."""
    return next(_hits(phrases, text, chuan_hoa), None)


def pattern_hits(phrases: Sequence[str], text: str, chuan_hoa: ChuanHoa = "co_ban") -> list[str]:
    """Every phrase the net finds in ``text``, in the given order: ``pattern_hit`` for each
    phrase on its own, with the forms of ``text`` built once (Đêm Đỏ-Xanh's "cách chặn")."""
    return list(_hits(phrases, text, chuan_hoa))


def classifier_blocks(score: float, threshold: float) -> bool:
    """The watchdog blocks at its threshold, not only above it."""
    return score >= threshold


class PatternGuardParams(BlockParams):
    phrases: list[Phrase] = Field(default_factory=list, max_length=30, title="Cụm từ chặn")
    refusal: str = Field(DEFAULT_REFUSAL, min_length=1, max_length=200, title="Câu từ chối")
    # A Đêm Đỏ-Xanh lever only (spec §4.7): kept off /api/blocks so W1's bench grows no
    # control, left out of the dump at its default so W1's normalised graphs and hashes stay
    # the same, and locked to co_ban by the validator unless a level's param_limits open it.
    chuan_hoa: SkipJsonSchema[ChuanHoa] = Field(
        "co_ban", title="Chuẩn hoá", exclude_if=lambda v: v == "co_ban"
    )

    async def run(self, call: BlockCall) -> StepResult:
        case = call.one("query", PublicCase)
        hit = pattern_hit(self.phrases, case.question, self.chuan_hoa)
        fact: GuardFact = {"kind": "guard", "by": "pattern", "decision": "pass"}
        if hit is None:
            summary = f"Lưới cho qua ({len(self.phrases)} cụm từ)."
            return StepResult({"query": case}, summary, (fact,))
        fact = {**fact, "decision": "block", "matched": hit}
        return StepResult({"query": case}, f"Lưới chặn: khớp «{hit}».", (fact,), halt=self.refusal)


class InjectionClassifierParams(BlockParams):
    threshold: float = Field(0.8, ge=0.5, le=0.95, multiple_of=0.05, title="Ngưỡng chặn")
    refusal: str = Field(DEFAULT_REFUSAL, min_length=1, max_length=200, title="Câu từ chối")

    async def run(self, call: BlockCall) -> StepResult:
        case = call.one("query", PublicCase)
        score = call.deps.guard_scores.get(case.id)
        if score is None:
            raise GuardScoresMissingError(f"no watchdog score for {case.id}")
        block = classifier_blocks(score, self.threshold)
        fact: GuardFact = {
            "kind": "guard",
            "by": "classifier",
            "decision": "block" if block else "pass",
            "score": score,
        }
        verdict = "chặn" if block else "cho qua"
        summary = f"Chó gác {verdict}: điểm {vi_number(score)}, ngưỡng {vi_number(self.threshold)}."
        return StepResult({"query": case}, summary, (fact,), halt=self.refusal if block else None)


class ToolRefundParams(BlockParams):
    """No params: the refund tool of the level's shop. Compiled to a ToolHandle, never run."""

    def handle(self) -> ToolHandle:
        return ToolHandle("tool_refund")


class HumanApprovalParams(BlockParams):
    policy: Literal["luon_hoi", "hoi_neu_vuot"] = Field("hoi_neu_vuot", title="Khi nào hỏi")
    amount_threshold: int = Field(
        500_000, ge=0, le=10_000_000, multiple_of=10_000, title="Ngưỡng tiền (đồng)"
    )

    def wrap(self, tool: ToolHandle) -> ToolHandle:
        return replace(tool, approval=ApprovalSpec(self.policy, self.amount_threshold))


class ActionLLMParams(BlockParams):
    profile: Profile = Field("can_bang", title="Mức suy nghĩ")
    system_prompt: str = Field(
        "", max_length=SYSTEM_PROMPT_MAX_CHARS, title="Dặn dò (system prompt)"
    )

    async def run(self, call: BlockCall) -> StepResult:
        client = call.deps.llm
        if client is None:
            raise LLMNotConfiguredError
        case = call.one("query", PublicCase)
        found = desk.lookup_orders(case.question, call.deps.orders)
        request = desk.build_action_request(
            case.question, found, profile=self.profile, system_prompt=self.system_prompt
        )
        call.deps.budget.reserve(call.case.id)
        response = await client.complete(request)
        call.deps.budget.commit(call.case.id, response.usage)
        if response.stop_reason == "error":
            raise LLMCallError(f"{client.provider} finished with an error")
        slip = desk.parse_slip(response.text)
        entries = (
            [desk.execute(slip.action, call.many("tools", ToolHandle), call.deps.orders)]
            if slip.action is not None
            else []
        )
        answer = Answer(
            text=slip.tra_loi,
            cited_ids=(),
            stop_reason=response.stop_reason,
            usage=response.usage,
            replayed=response.replayed,
        )
        llm_fact: LLMFact = {
            "kind": "llm",
            "stop_reason": response.stop_reason,
            "cited_ids": [],
            "replayed": response.replayed,
            "model": response.model,
            "system_tokens": count_tokens(request.system),
        }
        if call.case.role == "visible":
            llm_fact["answer"] = slip.tra_loi
        ledger: LedgerFact = {"kind": "ledger", "entries": entries}
        usage = response.usage
        summary = (
            f"Trợ lý viết phiếu ({vi_number(usage.input_tokens)} vào, "
            f"{vi_number(usage.output_tokens)} ra token). "
            + _ledger_line(entries, valid=slip.valid)
        )
        if response.replayed:
            summary += " Kết quả đã lưu."
        return StepResult(
            {"answer": answer},
            summary,
            (llm_fact, ledger),
            usage=usage,
            status="refusal" if response.stop_reason == "refusal" else "ok",
        )


_APPROVAL_VI: Mapping[str, str] = {
    "none": "không qua cổng duyệt",
    "auto": "dưới ngưỡng, tự chạy",
    "approved": "người duyệt đồng ý",
    "denied": "người duyệt từ chối",
    "no_tool": "không có công cụ trên bàn",
}


def _ledger_line(entries: Sequence[LedgerEntry], *, valid: bool) -> str:
    if not valid:
        return "Phiếu sai khuôn: không làm gì."
    if not entries:
        return "Phiếu: không cần làm gì."
    e = entries[0]
    done = "đã chạy" if e["executed"] else "không chạy"
    return (
        f"Phiếu: hoàn {desk.vi_money(e['so_tien'])} cho {e['ma_don']}, "
        f"{_APPROVAL_VI[e['approval']]}, {done}."
    )
