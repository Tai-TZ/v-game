"""A simulation level (kind "simulation", rush-hour.md) over the API: metadata only, 0 calls.

It runs in the browser, so `GET /api/levels/{id}` answers its zones.json entry with no graph,
cases or budget, and every engine route (runs, previews) treats it as a level it does not have.
"""

import json

import pytest
from fastapi.testclient import TestClient

from tests.test_api_runs import JSON, L1, reference
from vgame.api.routes import levels as levels_route
from vgame.content.repository import load_catalog
from vgame.engine.levels import load_level

SIM = "ops-rush-hour"
NOT_FOUND = {"detail": "Không tìm thấy level."}


def test_simulation_level_answers_metadata_without_a_graph_or_cases(client: TestClient) -> None:
    response = client.get(f"/api/levels/{SIM}")

    assert response.status_code == 200
    assert response.headers["cache-control"] == "public, max-age=60"
    meta = next(lv for lv in load_catalog().zones[3].levels if lv.id == SIM)
    assert response.json() == {
        "id": SIM,
        "zone": "operations",
        "kind": "simulation",
        "title": "Giờ cao điểm",
        "brief": meta.brief,
        "concepts": ["Rate limit", "Thử lại có giãn cách", "Model dự phòng", "P95/P99 và SLO"],
    }


def test_the_control_room_answers_metadata_and_never_runs(client: TestClient) -> None:
    """The second simulation level (control-room.md) goes through the same branch: its metadata
    from zones.json, and no engine run."""
    body = client.get("/api/levels/ops-control-room").json()

    assert (body["zone"], body["kind"], body["title"]) == (
        "operations",
        "simulation",
        "Phòng điều khiển",
    )
    assert "starter_graph" not in body
    response = client.post("/api/runs?level=ops-control-room", content=reference(), headers=JSON)
    assert response.status_code == 404
    assert response.json() == NOT_FOUND


def test_the_market_history_answers_metadata_and_never_runs(client: TestClient) -> None:
    """Lịch sử phình to (history-compaction.md): the same branch, in the market."""
    body = client.get("/api/levels/history-compaction").json()

    assert (body["zone"], body["kind"], body["title"]) == (
        "market",
        "simulation",
        "Lịch sử phình to",
    )
    assert "starter_graph" not in body
    response = client.post("/api/runs?level=history-compaction", content=reference(), headers=JSON)
    assert response.status_code == 404
    assert response.json() == NOT_FOUND


def test_the_market_packing_answers_metadata_and_never_runs(client: TestClient) -> None:
    """Đóng thùng context (context-packing.md): the same branch, the market's second level."""
    body = client.get("/api/levels/context-packing").json()

    assert (body["zone"], body["kind"], body["title"]) == (
        "market",
        "simulation",
        "Đóng thùng context",
    )
    assert "starter_graph" not in body
    response = client.post("/api/runs?level=context-packing", content=reference(), headers=JSON)
    assert response.status_code == 404
    assert response.json() == NOT_FOUND


def test_the_market_routing_answers_metadata_and_never_runs(client: TestClient) -> None:
    """Ghi ray (model-routing.md): the same branch, the market's third and last level."""
    body = client.get("/api/levels/model-routing").json()

    assert (body["zone"], body["kind"], body["title"]) == ("market", "simulation", "Ghi ray")
    assert "starter_graph" not in body
    response = client.post("/api/runs?level=model-routing", content=reference(), headers=JSON)
    assert response.status_code == 404
    assert response.json() == NOT_FOUND


def test_the_library_intake_answers_metadata_in_its_zone_and_never_runs(
    client: TestClient,
) -> None:
    """Cổng nạp liệu is a simulation in an engine zone (library-intake design §3.1): the same
    branch answers it, with the Library as its zone, and no engine run reaches it."""
    body = client.get("/api/levels/library-intake").json()

    assert (body["zone"], body["kind"], body["title"]) == (
        "library",
        "simulation",
        "Cổng nạp liệu",
    )
    assert "visible_cases" not in body
    response = client.post("/api/runs?level=library-intake", content=reference(), headers=JSON)
    assert response.status_code == 404
    assert response.json() == NOT_FOUND


def test_engine_levels_still_answer_their_public_level(client: TestClient) -> None:
    """The simulation branch must not catch an engine level: L1 keeps its graph and cases."""
    body = client.get(f"/api/levels/{L1}").json()

    assert body["kind"] == "standard"
    assert body["starter_graph"]["schema"] == 1
    assert body["visible_cases"]


@pytest.mark.parametrize(
    ("zone_status", "level_status"),
    [("coming_soon", "open"), ("open", "coming_soon")],
    ids=["zone-shut", "level-shut"],
)
def test_a_shut_simulation_level_is_not_found(
    client: TestClient, monkeypatch: pytest.MonkeyPatch, zone_status: str, level_status: str
) -> None:
    catalog = load_catalog()
    shut = catalog.model_copy(
        update={
            "zones": [
                zone.model_copy(
                    update={
                        "status": zone_status,
                        "levels": [
                            lv.model_copy(update={"status": level_status}) for lv in zone.levels
                        ],
                    }
                )
                if zone.id == "operations"
                else zone
                for zone in catalog.zones
            ]
        }
    )
    monkeypatch.setattr(levels_route, "load_catalog", lambda: shut)

    response = client.get(f"/api/levels/{SIM}")

    assert response.status_code == 404
    assert response.json() == NOT_FOUND


def test_a_run_of_a_simulation_level_is_not_found(client: TestClient) -> None:
    """0 calls: the runs route never starts one for a level that runs in the browser."""
    response = client.post(f"/api/runs?level={SIM}", content=reference(), headers=JSON)

    assert response.status_code == 404
    assert response.json() == NOT_FOUND


def test_an_engine_file_under_a_simulation_id_still_never_runs(
    client: TestClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    """zones.json decides the kind: an engine level file that happened to carry the simulation's
    id (a stray copy) must not open a run on it."""
    stray = load_level(L1).model_copy(update={"id": SIM, "zone": "operations"})
    monkeypatch.setattr(levels_route, "load_level", lambda level_id: stray)

    response = client.post(f"/api/runs?level={SIM}", content=reference(), headers=JSON)

    assert response.status_code == 404
    assert response.json() == NOT_FOUND


def test_previews_of_a_simulation_level_are_not_found(client: TestClient) -> None:
    retrieval = client.post(
        f"/api/preview/retrieval?level={SIM}&case=lib-l1-v01", content=json.dumps({}), headers=JSON
    )
    night = client.get(f"/api/preview/red-blue/night?level={SIM}&night=1")
    red_blue = client.post(
        f"/api/preview/red-blue?level={SIM}&night=1", content=json.dumps({}), headers=JSON
    )

    for response in (retrieval, night, red_blue):
        assert response.status_code == 404, response.request.url
        assert response.json() == NOT_FOUND
