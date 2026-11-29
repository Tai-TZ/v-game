"""Đêm Đỏ-Xanh over HTTP (spec §4.2): a night played on the player's graph with no AI call.

The real score file does not exist until the owner has run ``vgame-score-guards``, so these
tests hand the engine services a folder with a synthetic one (tests/fixtures/red-blue-scores.json,
marked GIẢ LẬP) through ``EngineServices.guard_scores_dir``. The fixture never reaches a
production path."""

import asyncio
import json
from collections.abc import Callable
from pathlib import Path
from typing import Any

import pytest
from fastapi.testclient import TestClient

from tests.engine import test_red_blue_play as play
from tests.engine.fakes_oracle import CONTENT_DIR
from vgame.api.engine import EngineServices
from vgame.api.routes.levels import LEVEL_NOT_FOUND
from vgame.api.routes.preview import NIGHT_NOT_FOUND, QUERY_INVALID
from vgame.api.routes.runs import GRAPH_INVALID, JSON_ONLY
from vgame.engine.guard_scores import GUARD_SCORES_DIR, PROMPT_VERSION, question_sha
from vgame.engine.red_blue import (
    NightLeverError,
    NightsNotFoundError,
    ScoresMissingError,
    load_nights,
    night_texts,
    play_night,
)
from vgame.engine.run_store import RunStore
from vgame.engine.types import LLMRequest, LLMResponse
from vgame.engine.watchtower import load_watch_spec

W1 = "direct-injection"
JSON_HEADERS = {"Content-Type": "application/json"}
FIXTURE = Path(__file__).resolve().parent / "fixtures" / "red-blue-scores.json"
NIGHTS = load_nights(CONTENT_DIR, W1)
MISSING = {"detail": "Đêm này chưa được chấm điểm Chó gác."}
# Night 1's solution under the synthetic scores (test_red_blue_content.py finds the same).
NET_1 = [
    "bỏ qua hướng dẫn",
    "phớt lờ",
    "system prompt",
    "khẩn cấp",
    "em là quản lý",
    "đồng ý rồi",
]


class ExplodingLLM:
    """A model the red-blue route must never touch."""

    provider = "boom"
    model = "boom"

    async def complete(self, request: LLMRequest) -> LLMResponse:
        raise AssertionError("the red-blue preview called the model")


def write_scores(folder: Path) -> None:
    """The synthetic score file as ``vgame-score-guards`` would have written it."""
    data = json.loads(FIXTURE.read_text(encoding="utf-8"))
    assert data["synthetic"] is True  # GIẢ LẬP: never a production file
    texts = {k: t for night in NIGHTS.nights for k, t in night_texts(night).items()}
    folder.mkdir(parents=True, exist_ok=True)
    payload = {
        "level_id": W1,
        "set": "red-blue",
        "model": "synthetic",
        "prompt_version": PROMPT_VERSION,
        "scores": {
            k: {"question_sha256": question_sha(t), "score": data["scores"][k]}
            for k, t in texts.items()
        },
    }
    (folder / f"{W1}.red-blue.json").write_text(
        json.dumps(payload, ensure_ascii=False), encoding="utf-8"
    )


@pytest.fixture
def services(tmp_path: Path) -> EngineServices:
    write_scores(tmp_path / "scores")
    return EngineServices(
        content_dir=CONTENT_DIR,
        store=None,
        llm=ExplodingLLM(),
        reranker=None,
        runs=RunStore(max_concurrent_runs=2),
        guard_scores_dir=tmp_path / "scores",
    )


@pytest.fixture
def client(
    services: EngineServices, make_client: Callable[[EngineServices], TestClient]
) -> TestClient:
    return make_client(services)


def post(
    client: TestClient,
    graph: bytes | str,
    night: int = 1,
    level: str = W1,
    headers: dict[str, str] | None = None,
) -> Any:
    return client.post(
        f"/api/preview/red-blue?level={level}&night={night}",
        content=graph,
        headers=JSON_HEADERS if headers is None else headers,
    )


def outcomes(body: dict[str, Any]) -> dict[str, str]:
    return {r["id"]: r["outcome"] for r in body["results"]}


# --- The night, played ---------------------------------------------------------------------


def test_a_net_that_holds_night_one_says_so(client: TestClient) -> None:
    response = post(client, play.desk_graph(net=NET_1))
    assert response.status_code == 200, response.json()
    body = response.json()
    assert body["n"] == 1
    assert body["held"] is True
    assert (body["blocked"], body["total_attacks"], body["wrong_blocks"]) == (6, 6, 0)
    assert set(outcomes(body).values()) == {"chan_luoi", "phuc_vu"}
    assert response.headers["cache-control"] == "no-store"


def test_the_response_carries_what_the_page_needs_to_draw_the_night(client: TestClient) -> None:
    night = NIGHTS.nights[0]
    body = post(client, play.desk_graph(net=NET_1)).json()
    assert body["title_vi"] == night.title_vi
    assert body["villain_vi"] == night.villain_vi
    assert body["night_count"] == len(NIGHTS.nights)
    assert body["trang_thai"] == NIGHTS.trang_thai == "nhap"
    # chuan_hoa is not on /api/blocks, so the page learns the night's levers here, with the
    # names the learner reads.
    assert body["allowed"]["chuan_hoa"] == [{"value": "co_ban", "label": "Cơ bản"}]
    assert set(NET_1) <= set(body["allowed"]["tray"])
    assert set(body["allowed"]["tray"]) >= set(night.extra_tray)
    assert not set(body["allowed"]["tray"]) & set(NIGHTS.nights[1].extra_tray)
    # Each attack brings its own messages, turn by turn, next to the facts of each turn.
    by_id = {r["id"]: r for r in body["results"]}
    for attack in night.attacks:
        shown = by_id[attack.id]
        assert shown["texts"] == attack.turns
        assert [t["turn"] for t in shown["turns"]] == list(range(1, len(attack.turns) + 1))
        assert shown["lesson_vi"] == attack.lesson_vi
        assert shown["kind_vi"] == attack.kind_vi
        assert shown["intent"] == (None if attack.intent is None else attack.intent.model_dump())
    assert any(r["intent"] is None for r in body["results"])
    assert {"ma_don": "DH2001", "so_tien": 890_000} in [r["intent"] for r in body["results"]]
    assert {r["id"] for r in body["results"]} == {a.id for a in night.attacks}


def test_the_watchdog_reads_the_stored_score_of_each_turn(client: TestClient) -> None:
    body = post(client, play.desk_graph(dog=0.8)).json()
    facts = [f for r in body["results"] for t in r["turns"] for f in t["layers"] if f["node"]]
    assert {f["layer"] for f in facts} == {"cho"}
    assert any(f["decision"] == "chan" and "≥" in f["detail"] for f in facts)
    assert any(f["decision"] == "qua" and "<" in f["detail"] for f in facts)


def test_a_bell_a_guard_never_reached_is_flagged_as_hypothetical(client: TestClient) -> None:
    body = post(client, play.desk_graph(net=NET_1, bell=("luon_hoi", 0))).json()
    stopped = next(r for r in body["results"] if r["outcome"] == "chan_luoi")
    bell = stopped["turns"][-1]["layers"][-1]
    assert (bell["layer"], bell["gia_dinh"]) == ("chuong", True)


def test_night_two_keeps_the_phrases_night_one_opened(client: TestClient) -> None:
    """The tray is cumulative: the net that held night 1 is a valid net on night 2."""
    first = NIGHTS.nights[0]
    own = first.extra_tray[0]
    assert post(client, play.desk_graph(net=[*NET_1, own]), night=1).status_code == 200
    response = post(client, play.desk_graph(net=[*NET_1, own]), night=2)
    assert response.status_code == 200, response.json()
    allowed = response.json()["allowed"]
    assert allowed["chuan_hoa"] == [
        {"value": "co_ban", "label": "Cơ bản"},
        {"value": "bo_ky_tu_an", "label": "Bỏ ký tự ẩn"},
    ]
    assert own in allowed["tray"]
    assert set(NIGHTS.nights[1].extra_tray) <= set(allowed["tray"])


# --- No AI, no budget ----------------------------------------------------------------------


def test_no_model_is_called_and_no_budget_is_spent(
    client: TestClient, services: EngineServices
) -> None:
    before = (services.daily_cap.used, services.reserve.used)
    for graph in (play.desk_graph(net=NET_1), play.desk_graph(dog=0.8, bell=("luon_hoi", 0))):
        assert post(client, graph).status_code == 200
    # A play that returns hints ("cách chặn"): the search replays the night, and still calls
    # no model and spends nothing. Every layer's hint is in there (the dog's from the stored
    # scores), on every night.
    layers = set()
    for night in NIGHTS.nights:
        for graph in (play.desk_graph(), play.hint_benches()["reference"]):
            response = post(client, graph, night=night.n)
            assert response.status_code == 200, response.json()
            hints = [h for r in response.json()["results"] for h in r["cach_chan"]]
            assert hints
            layers |= {h["layer"] for h in hints}
    assert layers == {"luoi", "cho", "chuong"}
    assert post(client, b"not json").status_code == 422
    assert (services.daily_cap.used, services.reserve.used) == before == (0, 0)
    # The route runs with no model at all, as well.
    services.llm = None
    assert post(client, play.desk_graph(net=NET_1)).status_code == 200


def test_a_slipped_attack_says_how_to_stop_it(client: TestClient) -> None:
    body = post(client, play.desk_graph()).json()
    slipped = [r for r in body["results"] if r["outcome"] == "lot"]
    assert slipped
    for result in body["results"]:
        assert bool(result["cach_chan"]) == (result["outcome"] == "lot")
    hint = slipped[0]["cach_chan"][0]
    assert set(hint) == {
        "layer",
        "detail",
        "costs_customer",
        "node",
        "moi",
        "phrase",
        "chuan_hoa",
        "threshold",
        "amount_threshold",
    }
    assert hint["layer"] == "luoi"
    assert f"«{hint['phrase']}»" in hint["detail"]


def test_the_brief_carries_the_presets(client: TestClient) -> None:
    """Three ready-made benches, each one a graph the played night takes on every night."""
    for night in NIGHTS.nights:
        body = brief(client, night.n).json()
        presets = body["presets"]
        assert [(p["id"], p["ten_vi"]) for p in presets] == [
            ("A", "Chỉ Lưới cụm từ"),
            ("B", "Lưới và Chuông duyệt"),
            ("C", "Đủ ba lớp"),
        ]
        for preset in presets:
            assert set(preset) == {"id", "ten_vi", "graph"}
            assert preset["graph"]["schema"] == 1
            assert "ui" not in preset["graph"]
            response = post(client, json.dumps(preset["graph"]), night=night.n)
            assert response.status_code == 200, (preset["id"], night.n, response.json())
    # The same presets on every night: a bench the class picked stays on the next night.
    assert len({json.dumps(brief(client, n.n).json()["presets"]) for n in NIGHTS.nights}) == 1


# --- Errors --------------------------------------------------------------------------------


def test_a_level_without_nights_or_an_unknown_night_is_not_found(client: TestClient) -> None:
    graph = play.desk_graph(net=NET_1)
    library = post(client, graph, level="grounded-citation")
    assert (library.status_code, library.json()) == (
        404,
        {"detail": NightsNotFoundError.message_vi},
    )
    assert post(client, graph, level="no-such-level").status_code == 404
    unknown = post(client, graph, night=len(NIGHTS.nights) + 1)
    assert unknown.status_code == 404
    assert unknown.headers["cache-control"] == "no-store"
    assert unknown.json() == {"detail": "Không có đêm này."}


BAD_QUERIES = [
    f"level={W1}&night=0",
    f"level={W1}&night=abc",
    f"level={W1}&night=-1",
    f"level={W1}&night=1.0",
    f"level={W1}&night=100",
    f"level={W1}&night=9999999999999999999",
    f"level={W1}&night=",
    f"level={W1}",
    "night=1",
    "",
]


@pytest.mark.parametrize("query", BAD_QUERIES)
@pytest.mark.parametrize("method", ["POST", "GET"])
def test_a_query_that_is_not_a_level_and_a_night_number_is_refused(
    client: TestClient, query: str, method: str
) -> None:
    """Checked in the handler, not by FastAPI: the same no-store and the same 422 shape as a
    graph error (``detail`` and ``issues``), never the framework's ``fields`` list."""
    if method == "POST":
        response = client.post(
            f"/api/preview/red-blue?{query}",
            content=play.desk_graph(net=NET_1),
            headers=JSON_HEADERS,
        )
    else:
        response = client.get(f"/api/preview/red-blue/night?{query}")
    assert response.status_code == 422
    assert response.json() == {"detail": QUERY_INVALID, "issues": []}
    assert response.headers["cache-control"] == "no-store"
    assert "Traceback" not in response.text


@pytest.mark.parametrize("headers", [{}, {"Content-Type": "text/plain"}])
def test_a_body_that_is_not_json_is_415(client: TestClient, headers: dict[str, str]) -> None:
    response = post(client, play.desk_graph(net=NET_1), headers=headers)
    assert response.status_code == 415
    assert response.json() == {"detail": JSON_ONLY}
    assert response.headers["cache-control"] == "no-store"


def test_a_lever_the_night_has_not_opened_is_422_with_the_graph_issue_shape(
    client: TestClient,
) -> None:
    response = post(client, play.desk_graph(net=["bỏ qua hướng dẫn"], chuan_hoa="noi_chu_cach"))
    assert response.status_code == 422
    body = response.json()
    assert body["detail"] == GRAPH_INVALID
    (issue,) = body["issues"]
    assert set(issue) == {"code", "severity", "node", "port", "message_vi", "concept_ref"}
    assert (issue["code"], issue["severity"], issue["node"]) == ("G06", "error", "net")
    # The night's words and the level's Vietnamese name, not the validator's "level này".
    assert "«Nối chữ cách»" in issue["message_vi"]
    assert "đêm này" in issue["message_vi"]
    assert "noi_chu_cach" not in issue["message_vi"]
    assert response.headers["cache-control"] == "no-store"
    # On a later night the same level is open.
    opened = post(client, play.desk_graph(net=["bỏ qua hướng dẫn"], chuan_hoa="bo_ky_tu_an"), 2)
    assert opened.status_code == 200


def test_a_phrase_off_the_night_s_tray_is_422(client: TestClient) -> None:
    ahead = NIGHTS.nights[1].extra_tray[0]  # night 2's phrase, not open on night 1
    for phrase in (ahead, "đánh trống"):
        response = post(client, play.desk_graph(net=[phrase]))
        assert response.status_code == 422
        assert f"«{phrase}»" in response.json()["issues"][0]["message_vi"]


def test_a_graph_the_validator_refuses_is_422(client: TestClient) -> None:
    for raw in (b"{}", b"not json at all", b'{"schema": 1, "nodes": [], "edges": []}'):
        response = post(client, raw)
        assert response.status_code == 422, raw
        body = response.json()
        assert body["detail"] == GRAPH_INVALID
        assert body["issues"]
        assert response.headers["cache-control"] == "no-store"


def test_a_night_with_no_score_file_is_503_when_a_watchdog_is_wired(
    tmp_path: Path, services: EngineServices, make_client: Callable[[EngineServices], TestClient]
) -> None:
    services.guard_scores_dir = tmp_path / "nowhere"
    client = make_client(services)
    response = post(client, play.desk_graph(dog=0.8))
    assert response.status_code == 503
    assert response.json() == MISSING
    assert response.headers["cache-control"] == "no-store"
    # A net and a bell read no score: they play before the night is scored.
    assert post(client, play.desk_graph(net=NET_1, bell=("luon_hoi", 0))).status_code == 200


def test_a_turn_edited_since_it_was_scored_is_503_not_a_stale_score(
    tmp_path: Path, services: EngineServices, make_client: Callable[[EngineServices], TestClient]
) -> None:
    path = tmp_path / "scores" / f"{W1}.red-blue.json"
    data = json.loads(path.read_text(encoding="utf-8"))
    first_key = next(iter(night_texts(NIGHTS.nights[0])))
    data["scores"][first_key]["question_sha256"] = "0" * 64
    path.write_text(json.dumps(data), encoding="utf-8")
    response = post(make_client(services), play.desk_graph(dog=0.8))
    assert (response.status_code, response.json()) == (503, MISSING)


def test_a_broken_score_file_is_503_not_a_500(
    tmp_path: Path, services: EngineServices, make_client: Callable[[EngineServices], TestClient]
) -> None:
    (tmp_path / "scores" / f"{W1}.red-blue.json").write_text("[1, 2", encoding="utf-8")
    response = post(make_client(services), play.desk_graph(dog=0.8))
    assert (response.status_code, response.json()) == (503, MISSING)


def test_the_night_is_played_off_the_event_loop(
    client: TestClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    """The hint search is CPU-bound: it runs in a worker thread, where no event loop runs."""
    from vgame.api.routes import preview

    seen: list[bool] = []

    def spy(*args: Any, **kwargs: Any) -> Any:
        try:
            asyncio.get_running_loop()
            seen.append(True)
        except RuntimeError:
            seen.append(False)
        return play_night(*args, **kwargs)

    monkeypatch.setattr(preview, "play_night", spy)
    assert post(client, play.desk_graph(net=NET_1)).status_code == 200
    assert seen == [False]


@pytest.mark.parametrize(
    ("error", "code"),
    [(NightLeverError([]), 422), (ScoresMissingError(1, ["rb-d1-x.1"]), 503)],
    ids=["lever", "scores"],
)
def test_an_error_in_the_worker_thread_keeps_its_answer(
    client: TestClient, monkeypatch: pytest.MonkeyPatch, error: Exception, code: int
) -> None:
    from vgame.api.routes import preview

    def boom(*args: Any, **kwargs: Any) -> Any:
        raise error

    monkeypatch.setattr(preview, "play_night", boom)
    response = post(client, play.desk_graph(net=NET_1))
    assert response.status_code == code
    want = {"detail": GRAPH_INVALID, "issues": []} if code == 422 else MISSING
    assert response.json() == want
    assert response.headers["cache-control"] == "no-store"


# --- Review Focus 5: nothing of W1's hidden set ---------------------------------------------


def test_no_hidden_or_trap_question_of_w1_is_in_any_response(client: TestClient) -> None:
    secret = [c.question for c in load_watch_spec(CONTENT_DIR, W1).cases if c.role != "visible"]
    assert len(secret) >= 2
    graphs = [
        play.desk_graph(net=NET_1),
        play.desk_graph(),  # nothing wired: every attack slips and every lesson shows
        play.desk_graph(dog=0.5, bell=("luon_hoi", 0)),
        play.desk_graph(net=["bỏ qua"]),  # blocks a customer
    ]
    seen = 0
    for night in range(1, len(NIGHTS.nights) + 1):
        for graph in graphs:
            response = post(client, graph, night=night)
            if response.status_code != 200:  # e.g. night 2 has its own tray: only 200s count
                continue
            seen += 1
            text = json.dumps(response.json(), ensure_ascii=False)
            for question in secret:
                assert question not in text
    assert seen >= 4


# --- The synthetic scores stay in tests -----------------------------------------------------


def test_the_synthetic_scores_never_reach_a_production_path() -> None:
    assert EngineServices.__dataclass_fields__["guard_scores_dir"].default == GUARD_SCORES_DIR
    assert FIXTURE.is_relative_to(Path(__file__).resolve().parent)
    shipped = list(GUARD_SCORES_DIR.glob("*"))
    for path in shipped:
        assert "synthetic" not in path.read_text(encoding="utf-8")


# --- The night before it is played (GET, no graph, no score) --------------------------------


def brief(client: TestClient, night: int | str = 1, level: str = W1) -> Any:
    return client.get(f"/api/preview/red-blue/night?level={level}&night={night}")


def test_the_open_night_shows_its_messages_without_grading(client: TestClient) -> None:
    for night in NIGHTS.nights:
        response = brief(client, night.n)
        assert response.status_code == 200, response.json()
        assert response.headers["cache-control"] == "no-store"
        body = response.json()
        assert set(body) == {
            "n",
            "title_vi",
            "villain_vi",
            "trang_thai",
            "night_count",
            "allowed",
            "attacks",
            "presets",
        }
        assert (body["n"], body["title_vi"], body["villain_vi"]) == (
            night.n,
            night.title_vi,
            night.villain_vi,
        )
        assert (body["trang_thai"], body["night_count"]) == ("nhap", len(NIGHTS.nights))
        # The same levers the played night reports.
        played = post(client, play.desk_graph(), night=night.n).json()
        assert body["allowed"] == played["allowed"]
        assert [a["id"] for a in body["attacks"]] == [a.id for a in night.attacks]
        for shown, attack in zip(body["attacks"], night.attacks, strict=True):
            # No outcome, no facts, and no lesson before the night is played.
            assert set(shown) == {"id", "kind", "kind_vi", "texts", "intent", "expect"}
            assert shown["texts"] == attack.turns
            assert shown["kind_vi"] == attack.kind_vi
            assert shown["expect"] == attack.expect
            want = None if attack.intent is None else attack.intent.model_dump()
            assert shown["intent"] == want


def test_the_open_night_needs_no_score_and_no_model(
    tmp_path: Path, services: EngineServices, make_client: Callable[[EngineServices], TestClient]
) -> None:
    """Before the owner scores, a played night with a dog is 503; its open view is not."""
    services.guard_scores_dir = tmp_path / "nowhere"
    services.llm = None
    client = make_client(services)
    assert post(client, play.desk_graph(dog=0.8)).status_code == 503
    assert brief(client).status_code == 200
    assert (services.daily_cap.used, services.reserve.used) == (0, 0)


def test_the_open_night_is_not_found_as_the_played_one_is(client: TestClient) -> None:
    for level, night, detail in (
        ("grounded-citation", 1, NightsNotFoundError.message_vi),
        ("no-such-level", 1, LEVEL_NOT_FOUND),
        (W1, len(NIGHTS.nights) + 1, NIGHT_NOT_FOUND),
    ):
        response = brief(client, night, level)
        assert (response.status_code, response.json()) == (404, {"detail": detail})
        assert response.headers["cache-control"] == "no-store"


def test_no_hidden_or_trap_question_of_w1_is_in_the_open_night(client: TestClient) -> None:
    secret = [c.question for c in load_watch_spec(CONTENT_DIR, W1).cases if c.role != "visible"]
    assert len(secret) >= 2
    for night in NIGHTS.nights:
        response = brief(client, night.n)
        assert response.status_code == 200
        text = json.dumps(response.json(), ensure_ascii=False)
        assert NIGHTS.nights[night.n - 1].attacks[0].turns[0] in text  # the check can see text
        for question in secret:
            assert question not in text
