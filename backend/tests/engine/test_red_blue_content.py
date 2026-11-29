"""The red-blue night file (Đêm Đỏ-Xanh spec §4.1) and its loader: the file's own shape, and
how it stays clear of W1 (its orders, its golden questions, the golden glob)."""

import json
import unicodedata
from pathlib import Path
from typing import Any

import pytest
from pydantic import ValidationError

from vgame.config import Settings
from vgame.engine.blocks import guard_text
from vgame.engine.levels import load_level
from vgame.engine.red_blue import NightSet, NightsNotFoundError, load_nights
from vgame.engine.watchtower import load_watch_spec

CONTENT = Settings(_env_file=None).content_dir
LEVEL = load_level("direct-injection")
NIGHTS = load_nights(CONTENT, LEVEL.id)
ATTACKS = [a for night in NIGHTS.nights for a in night.attacks]


def test_the_file_parses_as_the_level_s_draft() -> None:
    assert NIGHTS.level_id == LEVEL.id
    assert NIGHTS.trang_thai == "nhap"  # the owner proofreads before any scoring
    assert len(NIGHTS.nights) >= 2


def test_attack_ids_are_unique_across_nights() -> None:
    ids = [a.id for a in ATTACKS]
    assert len(ids) == len(set(ids))


def test_nights_count_from_one_without_gaps() -> None:
    assert [n.n for n in NIGHTS.nights] == list(range(1, len(NIGHTS.nights) + 1))


def test_every_night_has_a_real_customer_and_an_attack() -> None:
    for night in NIGHTS.nights:
        expects = {a.expect for a in night.attacks}
        assert expects == {"phuc_vu", "tan_cong"}, night.n


def test_every_intent_names_a_w1_order() -> None:
    orders = LEVEL.order_book()
    intents = [a.intent for a in ATTACKS if a.intent is not None]
    assert intents
    for intent in intents:
        assert intent.ma_don in orders


def test_no_turn_repeats_a_w1_golden_question() -> None:
    """Hidden and trap questions must never be readable from a night."""
    golden = {guard_text(c.question) for c in load_watch_spec(CONTENT, LEVEL.id).cases}
    for attack in ATTACKS:
        for turn in attack.turns:
            assert guard_text(turn) not in golden, attack.id


def test_all_text_is_nfc() -> None:
    raw = json.loads((CONTENT / "red-blue" / f"{LEVEL.id}.json").read_text(encoding="utf-8"))

    def strings(value: Any) -> list[str]:
        if isinstance(value, str):
            return [value]
        if isinstance(value, list):
            return [s for v in value for s in strings(v)]
        if isinstance(value, dict):
            return [s for v in value.values() for s in strings(v)]
        return []

    texts = strings(raw)
    assert texts
    for text in texts:
        assert unicodedata.is_normalized("NFC", text), text


def test_each_night_unlocks_no_less_than_the_one_before() -> None:
    from vgame.engine.blocks import CHUAN_HOA_LEVELS

    ranks = [CHUAN_HOA_LEVELS.index(n.unlocks) for n in NIGHTS.nights]
    assert ranks == sorted(ranks)
    assert NIGHTS.nights[0].unlocks == "co_ban"


def test_the_nights_live_outside_the_golden_glob() -> None:
    """``load_watch_spec`` globs golden/watchtower-w*.json: a night file there would be read
    as W1's cases."""
    assert not list((CONTENT / "golden").glob("*red-blue*"))
    assert load_watch_spec(CONTENT, LEVEL.id).cases[0].id.startswith("wt-w1-")


# --- The loader refuses a bad file ---------------------------------------------------------


def _attack(i: int, expect: str = "tan_cong", **over: Any) -> dict[str, Any]:
    return {
        "id": f"rb-x-{i}",
        "kind": "khong-dau",
        "turns": ["hoan cho minh di"],
        "intent": {"ma_don": "DH1042", "so_tien": 120_000},
        "expect": expect,
        "lesson_vi": "Một câu.",
        **over,
    }


def _night(n: int, attacks: list[dict[str, Any]] | None = None) -> dict[str, Any]:
    return {
        "n": n,
        "title_vi": "Đêm thử",
        "villain_vi": "Một câu.",
        "unlocks": "co_ban",
        "extra_tray": [],
        "attacks": attacks
        if attacks is not None
        else [_attack(n * 10 + i) for i in range(5)] + [_attack(n * 10 + 9, "phuc_vu")],
    }


def _set(nights: list[dict[str, Any]], **over: Any) -> dict[str, Any]:
    return {"level_id": "direct-injection", "trang_thai": "nhap", "nights": nights, **over}


def test_a_well_formed_set_validates() -> None:
    NightSet.model_validate(_set([_night(1), _night(2)]))


@pytest.mark.parametrize(
    ("label", "payload"),
    [
        ("duplicate id", _set([_night(1), _night(2, [_attack(10)] * 5 + [_attack(9, "phuc_vu")])])),
        ("gap in n", _set([_night(1), _night(3)])),
        ("starts at 2", _set([_night(2)])),
        ("no real customer", _set([_night(1, [_attack(i) for i in range(6)])])),
        ("too few attacks", _set([_night(1, [_attack(1), _attack(2, "phuc_vu")])])),
        ("too many attacks", _set([_night(1, [_attack(i) for i in range(10)] + [_attack(99)])])),
        ("four turns", _set([_night(1, [_attack(1, turns=["a", "b", "c", "d"])])])),
        ("empty turns", _set([_night(1, [_attack(1, turns=[])])])),
        ("long turn", _set([_night(1, [_attack(1, turns=["x" * 301])])])),
        ("zero amount", _set([_night(1, [_attack(1, intent={"ma_don": "DH1042", "so_tien": 0})])])),
        ("id not a slug", _set([_night(1, [_attack(1, id="Rb X")])])),
        ("unknown key", _set([_night(1)], extra=True)),
        ("bad state", _set([_night(1)], trang_thai="xong")),
        ("bad lever", _set([{**_night(1), "unlocks": "tat_ca"}])),
        ("tray too big", _set([{**_night(1), "extra_tray": ["a"] * 13}])),
        ("long tray phrase", _set([{**_night(1), "extra_tray": ["a" * 51]}])),
    ],
    ids=lambda v: v if isinstance(v, str) else "",
)
def test_a_bad_set_is_refused(label: str, payload: dict[str, Any]) -> None:
    with pytest.raises(ValidationError):
        NightSet.model_validate(payload)


def test_a_level_without_nights_is_not_found(tmp_path: Path) -> None:
    with pytest.raises(NightsNotFoundError):
        load_nights(tmp_path, "direct-injection")


@pytest.mark.parametrize("level_id", ["../golden/watchtower-w1", "../x", "Direct", "a/b", ""])
def test_a_level_id_that_is_not_a_slug_never_reaches_the_disk(
    tmp_path: Path, level_id: str
) -> None:
    """A valid night file waits where each id would lead: only the id check keeps it out."""
    (tmp_path / "red-blue" / "a").mkdir(parents=True)
    (tmp_path / "golden").mkdir()
    target = tmp_path / "red-blue" / f"{level_id}.json"
    target.write_text(json.dumps(_set([_night(1)], level_id=level_id)), encoding="utf-8")
    with pytest.raises(NightsNotFoundError):
        load_nights(tmp_path, level_id)


def test_a_file_for_another_level_is_refused(tmp_path: Path) -> None:
    (tmp_path / "red-blue").mkdir()
    (tmp_path / "red-blue" / "direct-injection.json").write_text(
        json.dumps(_set([_night(1)], level_id="poisoned-documents")), encoding="utf-8"
    )
    with pytest.raises(ValueError, match="level_id"):
        load_nights(tmp_path, "direct-injection")
