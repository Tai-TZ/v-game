import re
from collections.abc import Callable
from typing import Any

import pytest
from pydantic import ValidationError

from vgame.content.models import Catalog
from vgame.content.repository import load_catalog
from vgame.engine.levels import load_level
from vgame.engine.registry import UNRELEASED

Mutation = Callable[[dict[str, Any]], None]


def test_bundled_catalog_satisfies_invariants() -> None:
    catalog = load_catalog()

    zone_ids = [zone.id for zone in catalog.zones]
    level_ids = [level.id for zone in catalog.zones for level in zone.levels]
    assert zone_ids == ["library", "watchtower", "market", "operations"]
    assert len(set(level_ids)) == len(level_ids)
    for zone in catalog.zones:
        assert [level.order for level in zone.levels] == list(range(1, len(zone.levels) + 1))
        # An engine zone's engine levels end on its incident; a simulation may follow it (the
        # Library's Cổng nạp liệu), and the operations zone is simulations only. The market's
        # incident is its simulation, Lịch sử phình to, first while the one engine level waits.
        engine = [level for level in zone.levels if level.kind != "simulation"]
        if zone.id not in ("operations", "market"):
            assert engine[-1].kind == "incident"
            assert zone.levels[: len(engine)] == engine
    assert {zone.id: zone.status for zone in catalog.zones} == {
        "library": "open",
        "watchtower": "open",
        "market": "open",
        "operations": "open",
    }
    market = catalog.find_zone("market")
    assert market is not None
    assert [(level.id, level.kind, level.status) for level in market.levels] == [
        ("history-compaction", "simulation", "open"),
        ("context-packing", "simulation", "open"),
        ("model-routing", "standard", "coming_soon"),
    ]
    watchtower = catalog.find_zone("watchtower")
    assert watchtower is not None
    assert {level.id: level.status for level in watchtower.levels} == {
        "direct-injection": "open",
        "poisoned-documents": "coming_soon",
        "turncoat-agent": "coming_soon",
    }


def test_every_open_level_of_an_open_zone_is_playable() -> None:
    """The zone page offers "Vào màn" for exactly these: each needs its level file, and none of
    its blocks may still be held off GET /api/blocks (the client would not know the type)."""
    for zone in load_catalog().zones:
        if zone.status != "open":
            continue
        for level in zone.levels:
            if level.status != "open" or level.kind == "simulation":
                continue
            spec = load_level(level.id)
            assert spec.zone == zone.id, level.id
            assert not set(spec.allowed_blocks) & UNRELEASED, level.id


def test_the_operations_zone_opens_on_two_simulation_levels() -> None:
    """Trạm vận hành (rush-hour.md, control-room.md): open now, not behind a Library star."""
    operations = load_catalog().find_zone("operations")
    assert operations is not None
    assert (operations.name, operations.location, operations.status) == (
        "Trạm vận hành",
        "operations",
        "open",
    )
    assert [(lv.id, lv.title, lv.kind, lv.status) for lv in operations.levels] == [
        ("ops-rush-hour", "Giờ cao điểm", "simulation", "open"),
        ("ops-control-room", "Phòng điều khiển", "simulation", "open"),
    ]
    assert [lv.order for lv in operations.levels] == [1, 2]
    assert operations.levels[0].concepts == [
        "Rate limit",
        "Thử lại có giãn cách",
        "Model dự phòng",
        "P95/P99 và SLO",
    ]
    assert operations.levels[1].concepts == [
        "Báo theo triệu chứng",
        "Chất lượng là metric",
        "Cửa sổ và thời gian giữ",
        "So với nền",
        "Nhãn metric và PII",
    ]


def test_the_library_ends_on_cong_nap_lieu_open_at_once() -> None:
    """library-intake design §3.1: order 4 in the Library, a simulation, and open without a
    star at L2 (a learner has 4 calls a day, so many have none)."""
    library = load_catalog().find_zone("library")
    assert library is not None
    intake = library.levels[-1]
    assert (intake.id, intake.order, intake.title, intake.kind, intake.status) == (
        "library-intake",
        4,
        "Cổng nạp liệu",
        "simulation",
        "open",
    )
    assert intake.concepts == [
        "Chất lượng dữ liệu",
        "Chuẩn hóa Unicode NFC",
        "Upsert theo khóa",
        "Che PII trước khi embed",
    ]


def test_a_simulation_level_has_no_engine_level_file() -> None:
    """It runs in the browser with 0 calls: an engine file under its id would be a second,
    unused source the runs route could reach."""
    simulations = [
        level.id
        for zone in load_catalog().zones
        for level in zone.levels
        if level.kind == "simulation"
    ]
    assert simulations == [
        "library-intake",
        "history-compaction",
        "context-packing",
        "ops-rush-hour",
        "ops-control-room",
    ]
    for level_id in simulations:
        with pytest.raises(KeyError):
            load_level(level_id)


def test_zone_copy_has_no_em_dash() -> None:
    """UI copy rule: no em dashes in anything the zone pages show."""
    for zone in load_catalog().zones:
        texts = [zone.name, zone.summary, *zone.concepts]
        for level in zone.levels:
            texts += [level.title, level.brief, *level.concepts]
        assert not [t for t in texts if "\u2014" in t], zone.id


def test_level_briefs_call_the_assistant_tro_ly() -> None:
    """The brief is the first line a player reads under the title; the workbench says "trợ lý"."""
    for zone in load_catalog().zones:
        for level in zone.levels:
            assert not re.search(r"\bagent\b", level.brief, re.IGNORECASE), level.id


def test_level_cards_spell_khoa_like_the_ui() -> None:
    """The zone page shows the brief and concepts side by side: one spelling, "khóa"."""
    for zone in load_catalog().zones:
        for level in zone.levels:
            assert "khoá" not in " ".join([level.brief, *level.concepts]), level.id


def _level(level_id: str, order: int) -> dict[str, Any]:
    return {
        "id": level_id,
        "order": order,
        "title": "Tiêu đề",
        "brief": "Mô tả ngắn.",
        "concepts": ["Khái niệm"],
        "kind": "standard",
    }


def _valid_catalog() -> dict[str, Any]:
    return {
        "zones": [
            {
                "id": "alpha",
                "name": "Khu A",
                "summary": "Tóm tắt.",
                "concepts": ["Khái niệm"],
                "location": "library",
                "status": "open",
                "levels": [_level("alpha-one", 1), _level("alpha-two", 2)],
            },
            {
                "id": "beta",
                "name": "Khu B",
                "summary": "Tóm tắt.",
                "concepts": [],
                "location": "market",
                "status": "coming_soon",
                "levels": [_level("beta-one", 1)],
            },
        ]
    }


def test_valid_in_memory_catalog_passes() -> None:
    catalog = Catalog.model_validate(_valid_catalog())

    assert catalog.find_zone("beta") is not None
    assert catalog.find_zone("gamma") is None


def _set(path: tuple[str | int, ...], value: object) -> Mutation:
    def mutate(data: dict[str, Any]) -> None:
        target: Any = data
        for key in path[:-1]:
            target = target[key]
        target[path[-1]] = value

    return mutate


@pytest.mark.parametrize(
    ("mutation", "error"),
    [
        pytest.param(_set(("zones", 1, "id"), "alpha"), "duplicate zone ids", id="dup-zone"),
        pytest.param(
            _set(("zones", 1, "levels", 0, "id"), "alpha-one"),
            "duplicate level ids",
            id="dup-level-across-zones",
        ),
        pytest.param(_set(("zones", 0, "levels", 1, "order"), 3), "level orders", id="gap"),
        pytest.param(_set(("zones", 0, "levels", 0, "order"), 0), "greater than", id="zero"),
        pytest.param(
            _set(("zones", 0, "levels"), [_level("x-two", 2), _level("x-one", 1)]),
            "level orders",
            id="out-of-order",
        ),
        pytest.param(_set(("zones", 0, "levels", 0, "order"), "1"), "integer", id="str-order"),
        pytest.param(_set(("zones", 0, "secret"), True), "Extra inputs", id="extra-field"),
        pytest.param(_set(("zones", 0, "id"), "Alpha"), "pattern", id="bad-slug"),
        pytest.param(_set(("zones", 0, "status"), "closed"), "status", id="bad-status"),
        pytest.param(_set(("zones", 0, "location"), "moon"), "location", id="bad-location"),
        pytest.param(_set(("zones", 0, "name"), "   "), "at least 1", id="blank-name"),
        pytest.param(_set(("zones", 0, "levels", 0, "kind"), "boss"), "kind", id="bad-kind"),
        pytest.param(
            _set(("zones", 0, "levels", 0, "status"), "closed"), "status", id="bad-level-status"
        ),
        pytest.param(
            _set(("zones", 0, "levels", 0, "status"), "coming_soon"),
            "first level",
            id="open-zone-first-level-shut",
        ),
    ],
)
def test_malformed_catalog_is_rejected(mutation: Mutation, error: str) -> None:
    data = _valid_catalog()
    mutation(data)

    with pytest.raises(ValidationError, match=error):
        Catalog.model_validate(data)


def test_content_models_are_immutable() -> None:
    catalog = Catalog.model_validate(_valid_catalog())

    with pytest.raises(ValidationError, match="frozen"):
        catalog.zones[0].name = "Đổi tên"  # type: ignore[misc]
