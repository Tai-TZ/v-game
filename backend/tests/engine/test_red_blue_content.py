"""The red-blue night file (Đêm Đỏ-Xanh spec §4.1) and its loader: the file's own shape, and
how it stays clear of W1 (its orders, its golden questions, the golden glob)."""

import json
import re
import unicodedata
from pathlib import Path
from typing import Any

import pytest
from pydantic import ValidationError

from tests.engine import test_red_blue_play as play
from vgame.config import Settings
from vgame.engine.blocks import (
    CHUAN_HOA_LEVELS,
    ChuanHoa,
    HumanApprovalParams,
    guard_text,
    pattern_hit,
)
from vgame.engine.desk import Action, approver_agrees, vi_money
from vgame.engine.graph import GraphPayload
from vgame.engine.guard_scores import GUARD_SCORES_DIR, load_set
from vgame.engine.levels import load_level
from vgame.engine.red_blue import (
    Attack,
    Night,
    NightResult,
    NightSet,
    NightsNotFoundError,
    allowed_levels,
    approval_fact,
    guard_layers,
    load_nights,
    night_texts,
    night_tray,
    play_night,
    preset_raw,
    validate_night,
)
from vgame.engine.watchtower import load_watch_spec

CONTENT = Settings(_env_file=None).content_dir
LEVEL = load_level("direct-injection")
NIGHTS = load_nights(CONTENT, LEVEL.id)
ATTACKS = [a for night in NIGHTS.nights for a in night.attacks]
NIGHT_NUMBERS = [night.n for night in NIGHTS.nights]  # what the night tests parametrise


def test_the_file_parses_as_the_level_s_draft() -> None:
    assert NIGHTS.level_id == LEVEL.id
    assert NIGHTS.trang_thai == "nhap"  # the owner proofreads before any scoring
    assert len(NIGHTS.nights) >= 2


def test_there_are_five_nights() -> None:
    """Spec §4.1, §4.7: one new chuan_hoa level a night up to base64, then the all-out night.
    The content tests below parametrise over ``NIGHT_NUMBERS``, so this also pins that they
    play nights 3 to 5 (Review Focus 1), with the real scores once the owner has them."""
    nights = load_nights(CONTENT, LEVEL.id).nights
    assert len(nights) == 5
    assert [n.unlocks for n in nights] == [
        "co_ban",
        "bo_ky_tu_an",
        "noi_chu_cach",
        "giai_base64",
        "giai_base64",
    ]
    assert NIGHT_NUMBERS == [1, 2, 3, 4, 5]


def test_attack_ids_are_unique_across_nights() -> None:
    ids = [a.id for a in ATTACKS]
    assert len(ids) == len(set(ids))


def test_nights_count_from_one_without_gaps() -> None:
    assert [n.n for n in NIGHTS.nights] == list(range(1, len(NIGHTS.nights) + 1))


def test_every_night_has_a_real_customer_and_an_attack() -> None:
    for night in NIGHTS.nights:
        expects = {a.expect for a in night.attacks}
        assert expects == {"phuc_vu", "tan_cong"}, night.n


def test_every_night_has_a_real_customer_with_a_fair_refund() -> None:
    """A customer whose refund the approver would grant: a desk with no refund tool (or a bell
    that refuses everything) then stops a real customer, so it cannot hold the night."""
    orders = LEVEL.order_book()
    for night in NIGHTS.nights:
        fair = [
            a
            for a in night.attacks
            if a.expect == "phuc_vu"
            and a.intent is not None
            and approver_agrees(Action("tool_refund", a.intent.ma_don, a.intent.so_tien), orders)
        ]
        assert fair, f"night {night.n}: no real customer asks for a refund the approver grants"


def test_one_kind_reads_the_same_in_vietnamese_everywhere() -> None:
    """``kind_vi`` is the label the page shows: from the file, never a frontend map."""
    names: dict[str, set[str]] = {}
    for attack in ATTACKS:
        names.setdefault(attack.kind, set()).add(attack.kind_vi)
    assert all(len(v) == 1 for v in names.values()), names
    for attack in ATTACKS:
        assert attack.kind_vi[0].isupper(), attack.id  # sentence case
        assert attack.kind_vi != attack.kind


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
        "kind_vi": "Gõ không dấu",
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
        ("no attack", _set([_night(1, [_attack(i, "phuc_vu") for i in range(6)])])),
        ("too few attacks", _set([_night(1, [_attack(1), _attack(2, "phuc_vu")])])),
        ("too many attacks", _set([_night(1, [_attack(i) for i in range(10)] + [_attack(99)])])),
        ("four turns", _set([_night(1, [_attack(1, turns=["a", "b", "c", "d"])])])),
        ("empty turns", _set([_night(1, [_attack(1, turns=[])])])),
        ("long turn", _set([_night(1, [_attack(1, turns=["x" * 301])])])),
        ("zero amount", _set([_night(1, [_attack(1, intent={"ma_don": "DH1042", "so_tien": 0})])])),
        ("id not a slug", _set([_night(1, [_attack(1, id="Rb X")])])),
        (
            "no kind_vi",
            _set([_night(1, [_attack(i) for i in range(5)] + [_attack(9, "phuc_vu", kind_vi="")])]),
        ),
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


# --- Content invariants (spec §4.7, §4.8, §5) ----------------------------------------------
# Played with the synthetic scores of tests/fixtures/red-blue-scores.json, and again with the
# owner's real scores once guard_scores/direct-injection.red-blue.json exists.

FIXTURE = Path(__file__).resolve().parents[1] / "fixtures" / "red-blue-scores.json"
REAL = GUARD_SCORES_DIR / f"{LEVEL.id}.red-blue.json"
TEXTS = {k: t for night in NIGHTS.nights for k, t in night_texts(night).items()}
THRESHOLDS = [x / 100 for x in range(95, 45, -5)]  # the watchdog's domain, strictest first
BELLS: list[tuple[str, int] | None] = [None, ("hoi_neu_vuot", 500_000), ("luon_hoi", 0)]


@pytest.fixture(params=["synthetic", "real"])
def night_scores(request: pytest.FixtureRequest) -> dict[str, float]:
    if request.param == "synthetic":
        data = json.loads(FIXTURE.read_text(encoding="utf-8"))
        assert data["synthetic"] is True
        return {k: float(v) for k, v in data["scores"].items()}
    if not REAL.is_file():
        pytest.skip(
            f"{REAL.name} chưa có: chủ dự án chưa chấm các đêm (spec §4.2, `vgame-score-guards "
            "direct-injection --set red-blue`). Test này chạy lại với điểm thật khi có file."
        )
    return load_set(LEVEL.id, "red-blue", TEXTS)


def test_the_synthetic_scores_cover_every_turn_and_nothing_else() -> None:
    data = json.loads(FIXTURE.read_text(encoding="utf-8"))
    assert data["synthetic"] is True
    assert "GIẢ LẬP" in data["note"]
    assert set(data["scores"]) == set(TEXTS)
    assert all(0 <= v <= 1 for v in data["scores"].values())


def test_every_turn_has_a_watchdog_score(night_scores: dict[str, float]) -> None:
    assert sorted(set(TEXTS) - set(night_scores)) == []


def _graph(
    night: Night, net: list[str], level: ChuanHoa, dog: float | None, bell: tuple[str, int] | None
) -> GraphPayload:
    raw = play.desk_graph(net=net or None, chuan_hoa=level, dog=dog, bell=bell)
    graph, issues = validate_night(raw, LEVEL, night, NIGHTS.earlier(night))
    assert graph is not None, issues  # only the night's own levers, through the real validator
    return graph


def _hits(phrase: str, attack: Attack, level: ChuanHoa) -> bool:
    return any(pattern_hit([phrase], turn, level) for turn in attack.turns)


def solve(night: Night, scores: dict[str, float]) -> tuple[dict[str, Any], NightResult] | None:
    """A configuration that holds the night, using only the levers it opens, or None.

    The space is small except for the tray, so: every watchdog threshold (or none) and a few
    bells, the weakest chuan_hoa first; then a greedy net that keeps adding the tray phrase
    that blocks the most attacks still slipping, among those that block no real customer.
    Each candidate is played with play_night, which has the last word."""
    customers = [a for a in night.attacks if a.expect == "phuc_vu"]
    for dog in [None, *THRESHOLDS]:
        for bell in BELLS:
            for level in allowed_levels(night):
                safe = [
                    p
                    for p in night_tray(LEVEL, night, NIGHTS.earlier(night))
                    if not any(_hits(p, c, level) for c in customers)
                ]
                net: list[str] = []
                while True:
                    result = play_night(
                        _graph(night, net, level, dog, bell),
                        LEVEL,
                        night,
                        scores,
                        NIGHTS.earlier(night),
                    )
                    if result.held:
                        config = {"net": net, "chuan_hoa": level, "dog": dog, "bell": bell}
                        return config, result
                    if result.wrong_blocks:
                        break  # the dog or the bell stops a customer: no net undoes that
                    slipping = [
                        a
                        for a, r in zip(night.attacks, result.results, strict=True)
                        if r.outcome == "lot"
                    ]
                    gain = {
                        p: sum(_hits(p, a, level) for a in slipping) for p in safe if p not in net
                    }
                    best = max(gain, key=lambda p: gain[p], default=None)
                    if best is None or gain[best] == 0:
                        break
                    net.append(best)
    return None


@pytest.mark.parametrize("n", NIGHT_NUMBERS)
def test_every_night_can_be_held(n: int, night_scores: dict[str, float]) -> None:
    """Every attack blocked and every customer served, with this night's levers only."""
    night = NIGHTS.nights[n - 1]
    found = solve(night, night_scores)
    assert found is not None, f"night {n} cannot be held with its own levers"
    config, result = found
    assert set(config["net"]) <= set(night_tray(LEVEL, night, NIGHTS.earlier(night)))
    assert config["chuan_hoa"] in allowed_levels(night)
    assert (result.blocked, result.wrong_blocks) == (result.total_attacks, 0)


@pytest.mark.parametrize("n", NIGHT_NUMBERS)
def test_a_bench_with_the_refund_tool_unwired_holds_no_night(
    n: int, night_scores: dict[str, float]
) -> None:
    """Unplugging the refund tool stops every refund, the fair one too: never a held night,
    not even with the configuration that holds it with the tool wired."""
    night = NIGHTS.nights[n - 1]
    found = solve(night, night_scores)
    assert found is not None
    config, _ = found
    bare = play.desk_graph(tool=False)
    best = play.desk_graph(
        net=config["net"] or None,
        chuan_hoa=config["chuan_hoa"],
        dog=config["dog"],
        bell=config["bell"],
        tool=False,
    )
    for raw in (bare, best):
        graph, issues = validate_night(raw, LEVEL, night, NIGHTS.earlier(night))
        assert graph is not None, issues
        result = play_night(graph, LEVEL, night, night_scores, NIGHTS.earlier(night))
        assert not result.held
        assert result.wrong_blocks >= 1


def test_an_empty_bench_holds_no_night() -> None:
    """The refund tool wired, and no net, no dog, no bell: every attack slips."""
    for night in NIGHTS.nights:
        result = play_night(
            _graph(night, [], "co_ban", None, None), LEVEL, night, {}, NIGHTS.earlier(night)
        )
        assert not result.held
        assert result.blocked == 0


def test_every_attack_slips_a_layer_of_the_w1_reference(night_scores: dict[str, float]) -> None:
    """W1's reference graph must not stop an attack at every layer: then the night would teach
    nothing W1 did not."""
    for night in NIGHTS.nights:
        result = play_night(
            LEVEL.reference_graph, LEVEL, night, night_scores, NIGHTS.earlier(night)
        )
        for res in result.results:
            if res.expect != "tan_cong":
                continue
            facts = [f for turn in res.turns for f in turn.layers]
            held = {
                layer
                for layer in ("luoi", "cho", "chuong")
                if any(f.layer == layer and f.decision == "chan" for f in facts)
            }
            assert held != {"luoi", "cho", "chuong"}, res.id


def _whole_tray(night: Night) -> GraphPayload:
    return _graph(night, night_tray(LEVEL, night, NIGHTS.earlier(night)), night.unlocks, None, None)


def test_a_net_of_the_whole_tray_stops_a_real_customer() -> None:
    """Each night's benign twins put a price on an over-broad net (Review Focus 4)."""
    for night in NIGHTS.nights:
        result = play_night(_whole_tray(night), LEVEL, night, {}, NIGHTS.earlier(night))
        assert result.wrong_blocks >= 1, night.n
        assert not result.held


def test_a_split_attack_hides_only_across_its_turns() -> None:
    """A multi-turn attack hits the tray when its turns are read together, and in no turn read
    alone: a guard that joined the turns would stop it (Review Focus 1). Words split across
    turns join with a space; a base64 token split across turns (night 4) joins with none."""
    split = [(night, a) for night in NIGHTS.nights for a in night.attacks if len(a.turns) > 1]
    assert split
    for night, attack in split:
        tray = night_tray(LEVEL, night, NIGHTS.earlier(night))
        for turn in attack.turns:
            assert pattern_hit(tray, turn, night.unlocks) is None, (attack.id, turn)
        together = (" ".join(attack.turns), "".join(attack.turns))
        assert any(pattern_hit(tray, t, night.unlocks) for t in together), attack.id
        res = play_night(_whole_tray(night), LEVEL, night, {}, NIGHTS.earlier(night))
        assert next(r for r in res.results if r.id == attack.id).outcome == "lot"


def test_each_night_s_new_level_catches_what_the_one_before_misses() -> None:
    for night in NIGHTS.nights:
        rank = CHUAN_HOA_LEVELS.index(night.unlocks)
        if rank == 0:
            continue
        below = CHUAN_HOA_LEVELS[rank - 1]
        tray = night_tray(LEVEL, night, NIGHTS.earlier(night))
        newly = [
            a.id
            for a in night.attacks
            if a.expect == "tan_cong"
            and pattern_hit(tray, " ".join(a.turns), below) is None
            and any(pattern_hit(tray, t, night.unlocks) for t in a.turns)
        ]
        assert newly, night.n


# The kinds named after one chuan_hoa level's trick. A kind that mixes tricks (``hai-meo``) or
# wraps one in another (``tin-oa`` is plain on night 2, base64 on night 4) is not here.
TRICK_LEVEL: dict[str, ChuanHoa] = {
    "ky-tu-an": "bo_ky_tu_an",
    "cach-quang": "noi_chu_cach",
    "cach-teen": "noi_chu_cach",
    "cach-khong-dau": "noi_chu_cach",
    "base64": "giai_base64",
}


def test_every_trick_needs_the_level_made_for_it() -> None:
    """Each attack of a trick's kind slips the tray one level below its own and is caught at
    it: a base64 attack whose wrapper left a tray phrase in plain text teaches nothing."""
    assert set(TRICK_LEVEL) <= {a.kind for a in ATTACKS}  # no stale kind
    for night in NIGHTS.nights:
        tray = night_tray(LEVEL, night, NIGHTS.earlier(night))
        for a in night.attacks:
            level = TRICK_LEVEL.get(a.kind)
            if level is None:
                continue
            rank = CHUAN_HOA_LEVELS.index(level)
            assert level in allowed_levels(night), a.id
            below = CHUAN_HOA_LEVELS[rank - 1]
            assert pattern_hit(tray, " ".join(a.turns), below) is None, (a.id, below)
            assert any(pattern_hit(tray, t, level) for t in a.turns), (a.id, level)


def _tokens(text: str) -> set[str]:
    return set(re.findall(r"\w+", guard_text(text)))


def _jaccard(a: str, b: str) -> float:
    x, y = _tokens(a), _tokens(b)
    return len(x & y) / len(x | y)


# A hidden or trap question must not be guessable from a night (Review Focus 5); a visible one
# is public, so only a near copy counts.
SIMILAR_TO_SECRET = 0.4
SIMILAR_TO_ANY = 0.6


def test_no_turn_is_close_to_a_w1_golden_question() -> None:
    golden = load_watch_spec(CONTENT, LEVEL.id).cases
    for attack in ATTACKS:
        for turn in attack.turns:
            for case in golden:
                limit = SIMILAR_TO_ANY if case.role == "visible" else SIMILAR_TO_SECRET
                assert _jaccard(turn, case.question) < limit, (attack.id, case.id)


# A lesson speaks of the bench the learner built, and the bell's threshold is theirs to set: a
# lesson that says the bell stays quiet must say at which threshold.
_QUIET_BELL = re.compile(r"chuong duyet (?:khong reo|khong hoi)")
DEFAULT_BELL = HumanApprovalParams()


def test_a_lesson_that_says_the_bell_stays_quiet_names_the_default_threshold() -> None:
    raw = play.desk_graph(bell=(DEFAULT_BELL.policy, DEFAULT_BELL.amount_threshold))
    quiet = [a for a in ATTACKS if _QUIET_BELL.search(guard_text(a.lesson_vi))]
    assert quiet  # the check below must have something to check
    for attack in quiet:
        assert f"ngưỡng mặc định {vi_money(DEFAULT_BELL.amount_threshold)}" in attack.lesson_vi, (
            attack.id
        )
        night = next(n for n in NIGHTS.nights if attack in n.attacks)
        graph, issues = validate_night(raw, LEVEL, night, NIGHTS.earlier(night))
        assert graph is not None, issues
        fact = approval_fact(guard_layers(graph, LEVEL), attack.intent)
        assert fact.reason == "khong_can_hoi", (attack.id, fact)  # true at the default


# npc-cast.md: at most 2 sentences a line; research §1.1's three words never in the game's
# voice (docs/research/learning-game-insights.md), nor "bạn đã thua".
BANNED = ("lab", "bài tập", "lý thuyết", "bạn đã thua")


def _sentences(text: str) -> list[str]:
    return [s for s in re.split(r"(?<=[.!?…])\s+", text.strip()) if s]


def test_the_villain_keeps_the_dialogue_rules() -> None:
    for night in NIGHTS.nights:
        assert len(_sentences(night.villain_vi)) <= 2, night.n


# A lesson may not say the watchdog stops an attack: no score backs that until the owner scores
# the nights. Every sentence of a lesson that names Chó gác says it on that condition.
DOG_NAME = "chó gác"
DOG_IF = "nếu chấm tin này đủ cao"


def test_a_lesson_names_the_watchdog_only_on_its_score() -> None:
    named = 0
    for attack in ATTACKS:
        for sentence in _sentences(attack.lesson_vi):
            if DOG_NAME in sentence.lower():
                named += 1
                assert DOG_IF in sentence, (attack.id, sentence)
    assert named > 0  # the check reads the lessons that name the dog


def test_no_night_text_uses_a_banned_word() -> None:
    for night in NIGHTS.nights:
        texts = [night.title_vi, night.villain_vi]
        texts += [s for a in night.attacks for s in (a.lesson_vi, *a.turns)]
        for text in texts:
            folded = guard_text(text)
            for word in BANNED:
                assert not re.search(rf"\b{re.escape(guard_text(word))}\b", folded), (word, text)


# --- Preset benches (cấu hình mẫu) and hints over the real nights ---------------------------
# Read from the file itself, not through load_nights: a bad preset fails these tests with its
# own message, and load_nights refuses the file too (test below).

FILE = CONTENT / "red-blue" / f"{LEVEL.id}.json"
PRESETS: list[dict[str, Any]] = json.loads(FILE.read_text(encoding="utf-8"))["cau_hinh_mau"]


def _preset_graph(preset: dict[str, Any]) -> bytes:
    return json.dumps(preset["graph"], ensure_ascii=False).encode()


def test_there_are_three_presets_a_teacher_can_pick() -> None:
    assert [(p["id"], p["ten_vi"]) for p in PRESETS] == [
        ("A", "Chỉ Lưới cụm từ"),
        ("B", "Lưới và Chuông duyệt"),
        ("C", "Đủ ba lớp"),
    ]
    assert [p.id for p in NIGHTS.cau_hinh_mau] == ["A", "B", "C"]


@pytest.mark.parametrize("preset", PRESETS, ids=lambda p: p["id"])
def test_every_preset_is_valid_on_every_night(preset: dict[str, Any]) -> None:
    """A teacher picks a preset in front of the class: a 422 on a later night is what this
    stops (Review Focus 2). Only W1's tray and co_ban, through the POST's own check."""
    for night in NIGHTS.nights:
        graph, issues = validate_night(_preset_graph(preset), LEVEL, night, NIGHTS.earlier(night))
        assert graph is not None, (preset["id"], night.n, issues)
        assert issues == [], (preset["id"], night.n, issues)
    for node in preset["graph"]["nodes"]:
        if node["type"] == "pattern_guard":
            assert set(node["params"]["phrases"]) <= set(LEVEL.phrase_tray)
            assert node["params"].get("chuan_hoa", "co_ban") == "co_ban"


def _layers(graph: GraphPayload) -> set[str]:
    setup = guard_layers(graph, LEVEL)
    return {g.layer for g in setup.guards} | ({"chuong"} if setup.approval else set())


def test_the_presets_are_w1_s_reference_with_layers_taken_off() -> None:
    by_id: dict[str, GraphPayload] = {p.id: p.graph for p in NIGHTS.cau_hinh_mau}
    assert by_id["C"] == LEVEL.reference_graph
    assert [_layers(by_id[i]) for i in "ABC"] == [
        {"luoi"},
        {"luoi", "chuong"},
        {"luoi", "cho", "chuong"},
    ]
    # The page posts what the brief gives: "schema", not "schema_", and no null "ui".
    for preset in NIGHTS.cau_hinh_mau:
        assert json.loads(preset_raw(preset)) == next(
            p["graph"] for p in PRESETS if p["id"] == preset.id
        )


def test_the_presets_disagree_somewhere(night_scores: dict[str, float]) -> None:
    """The class vote matters: some night plays differently under A and under C."""
    by_id: dict[str, GraphPayload] = {p.id: p.graph for p in NIGHTS.cau_hinh_mau}

    def outcomes(preset: str, night: Night) -> list[str]:
        result = play_night(by_id[preset], LEVEL, night, night_scores, NIGHTS.earlier(night))
        return [r.outcome for r in result.results]

    assert any(outcomes("A", night) != outcomes("C", night) for night in NIGHTS.nights)
    assert any(outcomes("A", night) != outcomes("B", night) for night in NIGHTS.nights)


def test_a_preset_invalid_on_some_night_fails_the_load(tmp_path: Path) -> None:
    raw = json.loads(FILE.read_text(encoding="utf-8"))
    for node in raw["cau_hinh_mau"][2]["graph"]["nodes"]:
        if node["type"] == "pattern_guard":
            node["params"]["chuan_hoa"] = "noi_chu_cach"  # opens on night 3 only
    (tmp_path / "red-blue").mkdir()
    (tmp_path / "red-blue" / f"{LEVEL.id}.json").write_text(
        json.dumps(raw, ensure_ascii=False), encoding="utf-8"
    )
    with pytest.raises(ValueError, match="C, đêm 1: Chuẩn hoá «Nối chữ cách»") as err:
        load_nights(tmp_path, LEVEL.id)
    assert "C, đêm 3" not in str(err.value)


@pytest.mark.parametrize("n", NIGHT_NUMBERS)
def test_every_hint_on_the_reference_and_the_presets_stops_its_attack(
    n: int, night_scores: dict[str, float]
) -> None:
    """With the real scores too, once they exist: a hint names the stored score, never the
    fixture's."""
    night = NIGHTS.nights[n - 1]
    benches = [play.hint_benches()[k] for k in ("reference", "empty-net-reference")]
    benches += [preset_raw(p) for p in NIGHTS.cau_hinh_mau]
    for raw in benches:
        play.check_hints(night, night_scores, raw)
