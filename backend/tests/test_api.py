import logging

import pytest
from fastapi.testclient import TestClient

from vgame.content.repository import load_catalog


def test_health(client: TestClient) -> None:
    response = client.get("/api/health")

    assert response.status_code == 200
    assert response.json() == {"status": "ok"}


def test_health_answers_head_for_uptime_monitors(client: TestClient) -> None:
    # Free uptime monitors send HEAD and report anything but 2xx as down.
    response = client.head("/api/health")

    assert response.status_code == 200
    assert response.content == b""


def test_list_zones_returns_summaries_in_content_order(client: TestClient) -> None:
    response = client.get("/api/zones")

    assert response.status_code == 200
    assert response.headers["cache-control"] == "public, max-age=60"
    zones = response.json()["zones"]
    assert [zone["id"] for zone in zones] == ["library", "watchtower", "market", "operations"]
    library = zones[0]
    assert library == {
        "id": "library",
        "name": "Thư viện",
        "summary": library["summary"],
        "concepts": library["concepts"],
        "location": "library",
        "status": "open",
        "level_count": 4,
    }
    assert "levels" not in library
    assert zones[3] == {
        "id": "operations",
        "name": "Trạm vận hành",
        "summary": zones[3]["summary"],
        "concepts": zones[3]["concepts"],
        "location": "operations",
        "status": "open",
        "level_count": 2,
    }


def test_operations_zone_detail_lists_its_simulation_levels(client: TestClient) -> None:
    response = client.get("/api/zones/operations")

    assert response.status_code == 200
    levels = response.json()["levels"]
    assert [(lv["id"], lv["kind"], lv["status"]) for lv in levels] == [
        ("ops-rush-hour", "simulation", "open"),
        ("ops-control-room", "simulation", "open"),
    ]


def test_zone_detail_includes_ordered_levels(client: TestClient) -> None:
    response = client.get("/api/zones/library")

    assert response.status_code == 200
    assert response.headers["cache-control"] == "public, max-age=60"
    body = response.json()
    zone = load_catalog().find_zone("library")
    assert zone is not None
    assert body == zone.model_dump()
    assert [level["order"] for level in body["levels"]] == [1, 2, 3, 4]
    assert body["levels"][0]["title"] == "Thôi bịa điều luật"
    assert body["levels"][2]["kind"] == "incident"
    # Cổng nạp liệu (library-intake design §3.1): a simulation after the incident, open at once.
    assert (body["levels"][3]["id"], body["levels"][3]["kind"]) == ("library-intake", "simulation")
    assert body["levels"][3]["status"] == "open"


def test_unknown_zone_returns_404_with_vietnamese_detail(client: TestClient) -> None:
    response = client.get("/api/zones/unknown-zone")

    assert response.status_code == 404
    assert response.json() == {"detail": "Không tìm thấy khu học."}


@pytest.mark.parametrize(
    "zone_id",
    ["Library", "1library", "a", "lib_rary", "x" * 33, "library%20x"],
)
def test_malformed_zone_id_returns_422(client: TestClient, zone_id: str) -> None:
    response = client.get(f"/api/zones/{zone_id}")

    assert response.status_code == 422


@pytest.mark.parametrize(
    ("method", "path", "status", "detail"),
    [
        ("GET", "/api/runs/..%2f..%2fetc/events", 404, "Không tìm thấy đường dẫn."),
        ("GET", "/api/khong-co", 404, "Không tìm thấy đường dẫn."),
        ("DELETE", "/api/health", 405, "Phương thức này không được hỗ trợ."),
    ],
)
def test_framework_errors_answer_in_vietnamese(
    client: TestClient, method: str, path: str, status: int, detail: str
) -> None:
    response = client.request(method, path)
    assert response.status_code == status
    assert response.json() == {"detail": detail}
    if status == 405:
        assert response.headers["allow"] == "GET"  # the framework's headers are kept


def test_app_info_lines_reach_the_server_log(client: TestClient) -> None:
    # uvicorn configures only its own loggers, so without a handler on "vgame" the per-run
    # Gemini accounting line (INFO, runtime.py) never shows in the Render log.
    log = logging.getLogger("vgame")
    assert logging.getLogger("vgame.engine.runtime").isEnabledFor(logging.INFO)
    assert len([h for h in log.handlers if h.get_name() == "vgame"]) == 1
