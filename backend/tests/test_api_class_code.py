"""The class code (daily-shift §3.4): with one set, only someone who has it starts a run, so a
stranger cannot spend the class's AI calls or hold the one run slot. Offline: Oracle LLM."""

from collections.abc import Callable
from typing import Any

import pytest
from fastapi.testclient import TestClient
from pydantic import SecretStr

from tests.engine.fakes_oracle import oracle_llm, spec
from tests.test_api_runs import JSON, L1, engine, read_events, reference
from vgame.api.engine import EngineServices
from vgame.config import Settings
from vgame.main import create_app

MakeClient = Callable[[EngineServices], TestClient]

CODE = "k7pm4xqt"
REVIEW = next(c.id for c in spec(L1).cases if c.role == "review")
SCOPES = {"star": "", "samples": "&scope=mau", "variant": f"&scope=bien_the&case={REVIEW}"}


def services(code: str | None = CODE) -> EngineServices:
    built = engine(oracle_llm(), max_runs=1)
    built.class_code = None if code is None else SecretStr(code)
    return built


def post(client: TestClient, scope: str = "", *, body: str | None = None, **headers: Any) -> Any:
    named = {name.replace("_", "-"): value for name, value in headers.items()}
    return client.post(
        f"/api/runs?level={L1}{scope}",
        content=reference() if body is None else body,
        headers=JSON | named,
    )


def test_with_no_code_set_anyone_runs(make_client: MakeClient) -> None:
    client = make_client(services(code=None))
    assert client.get("/api/quota").json()["class_code_required"] is False
    for headers in ({}, {"class_code": "whatever"}):
        response = post(client, **headers)
        assert response.status_code == 202, response.text
        read_events(client, response.json()["run_id"])


@pytest.mark.parametrize("scope", SCOPES.values(), ids=SCOPES)
@pytest.mark.parametrize("sent", [None, "", "  ", " - "], ids=["none", "empty", "blank", "dash"])
def test_no_run_starts_without_the_code(
    make_client: MakeClient, scope: str, sent: str | None
) -> None:
    client = make_client(services())
    response = post(client, scope, **({} if sent is None else {"class_code": sent}))
    assert response.status_code == 403
    assert response.json() == {
        "detail": "Cần mã lớp để chạy AI. Nhập mã giảng viên đưa cho lớp.",
        "code": "class_code_missing",
    }


@pytest.mark.parametrize("scope", SCOPES.values(), ids=SCOPES)
@pytest.mark.parametrize(
    "sent",
    ["another-class", CODE[:-1], f"{CODE}2", CODE[::-1], "k7pm4xqṭ".encode(), b"\xff\xfe"],
    ids=["other", "one-short", "one-long", "reversed", "accented", "not-utf8"],
)
def test_no_run_starts_with_a_wrong_code(
    make_client: MakeClient, scope: str, sent: str | bytes
) -> None:
    client = make_client(services())
    response = post(client, scope, class_code=sent)
    assert response.status_code == 403
    assert response.json() == {
        "detail": "Mã lớp chưa khớp. Xem lại từng ký tự, hoặc hỏi giảng viên mã đang dùng.",
        "code": "class_code_wrong",
    }


@pytest.mark.parametrize("scope", SCOPES.values(), ids=SCOPES)
def test_the_code_starts_every_kind_of_run(make_client: MakeClient, scope: str) -> None:
    response = post(make_client(services()), scope, class_code=CODE)
    assert response.status_code == 202, response.text


@pytest.mark.parametrize("typed", ["k7pm-4xqt", "K7PM-4XQT", " k7pm 4xqt ", "K7Pm4xQt"])
def test_the_code_reads_the_same_however_it_is_typed(make_client: MakeClient, typed: str) -> None:
    assert post(make_client(services()), class_code=typed).status_code == 202


def test_a_refused_request_costs_the_class_nothing(make_client: MakeClient) -> None:
    built = services()
    client = make_client(built)
    for scope in SCOPES.values():
        post(client, scope)
        post(client, scope, class_code="another-class")
    assert built.daily_cap.used == 0
    assert built.reserve.used == 0
    assert built.tasks == {}
    # The one run slot is still free for the class.
    assert post(client, class_code=CODE).status_code == 202


def test_a_stranger_is_refused_before_the_graph_is_read(make_client: MakeClient) -> None:
    client = make_client(services())
    assert post(client, body="not a graph").status_code == 403
    assert post(client, body="not a graph", class_code=CODE).status_code == 422
    unknown = client.post("/api/runs?level=no-such-level", content="{}", headers=JSON)
    assert unknown.status_code == 403


def test_an_endless_code_is_refused_at_the_boundary(make_client: MakeClient) -> None:
    response = post(make_client(services()), class_code="x" * 65)
    assert response.status_code == 422
    assert response.json()["fields"] == ["header.class-code"]


def test_what_costs_no_ai_call_needs_no_code(make_client: MakeClient) -> None:
    client = make_client(services())
    visible = next(c.id for c in spec(L1).cases if c.role == "visible")
    preview = client.post(
        f"/api/preview/retrieval?level={L1}&case={visible}", content=reference(), headers=JSON
    )
    assert preview.status_code == 200, preview.text
    for path in ("/api/health", "/api/zones", "/api/blocks", f"/api/levels/{L1}", "/api/quota"):
        assert client.get(path).status_code == 200, path


def test_the_site_learns_that_a_code_is_needed_and_never_the_code(make_client: MakeClient) -> None:
    built = services()
    response = make_client(built).get("/api/quota")
    assert response.json()["class_code_required"] is True
    assert CODE not in response.text
    assert CODE not in repr(built)  # a log line of the services


def test_the_setting_reaches_the_route(settings: Settings) -> None:
    # Through build_engine, as uvicorn starts it: no fake services to hide a missing wire.
    values = settings.model_dump() | {"class_code": "K7PM-4XQT"}
    with TestClient(create_app(Settings(**values, _env_file=None))) as client:
        assert client.get("/api/quota").json()["class_code_required"] is True
        assert post(client).status_code == 403
        assert post(client, class_code=CODE).status_code == 503  # let in; this app has no key
