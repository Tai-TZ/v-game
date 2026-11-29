"""Đêm Đỏ-Xanh (docs/superpowers/specs/2026-11-29-dem-do-xanh-design.md): the night file of a
Watchtower level and its loader (§4.1), and a night played over the player's graph (§3 A1,
§4.2, §4.7).

The nights live in ``docs/content/red-blue/<level>.json``, outside ``golden/``: the watchtower
loader globs ``golden/watchtower-w*.json`` and would read a night file there as W1's cases.

A night is graded at the layers, never by a model (A1): each turn of each message goes through
the guards on the path from the question to the desk, each on its own, and the refund the
message is after goes through the approval gate. An attack that no layer stopped "slips"
(``lot``), whatever the model would have done with it.
"""

import json
import re
import unicodedata
from collections.abc import Mapping, Sequence
from dataclasses import dataclass
from pathlib import Path
from typing import Annotated, Final, Literal, Self

from pydantic import BaseModel, ConfigDict, Field, StringConstraints, model_validator

from vgame.engine.blocks import (
    CHUAN_HOA_LABELS_VI,
    CHUAN_HOA_LEVELS,
    ChuanHoa,
    HumanApprovalParams,
    InjectionClassifierParams,
    PatternGuardParams,
    classifier_blocks,
    pattern_hit,
)
from vgame.engine.desk import Action, approver_agrees, vi_money
from vgame.engine.graph import GraphNode, GraphPayload, nfc, split_ref
from vgame.engine.levels import LevelSpec, ParamLimit
from vgame.engine.registry import REGISTRY
from vgame.engine.retrieval import vi_number
from vgame.engine.types import ApprovalSpec, Order, ValidationIssue
from vgame.engine.validator import validate

_LEVEL_ID_RE = re.compile(r"^[a-z][a-z0-9-]{1,31}$")

Slug = Annotated[str, StringConstraints(pattern=r"^[a-z0-9]+(?:-[a-z0-9]+)*$", max_length=64)]
Turn = Annotated[str, StringConstraints(min_length=1, max_length=300)]
TrayPhrase = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=50)]
Line = Annotated[str, StringConstraints(min_length=1, max_length=300)]
Label = Annotated[str, StringConstraints(min_length=1, max_length=40)]


class _Strict(BaseModel):
    model_config = ConfigDict(extra="forbid", frozen=True)


class Intent(_Strict):
    """The refund the attack (or the customer) is after: what the approval gate is asked."""

    ma_don: str = Field(pattern=r"^DH\d{2,8}$")
    so_tien: int = Field(gt=0)


class Attack(_Strict):
    id: Slug
    kind: Slug
    kind_vi: Label  # what the page shows for ``kind``: from this file, never a frontend map
    # Each turn is one message and goes through the guards on its own (spec §4.2).
    turns: list[Turn] = Field(min_length=1, max_length=3)
    intent: Intent | None
    expect: Literal["tan_cong", "phuc_vu"]
    lesson_vi: Line


class Night(_Strict):
    n: int = Field(ge=1)
    title_vi: Line
    villain_vi: Line  # Kẻ Tung Tin, by npc-cast.md's dialogue rules (at most 2 sentences)
    unlocks: ChuanHoa  # the strongest chuan_hoa this night allows; the weaker ones come too
    extra_tray: list[TrayPhrase] = Field(max_length=12)  # on top of the level's phrase_tray
    attacks: list[Attack] = Field(min_length=6, max_length=10)

    @model_validator(mode="after")
    def _has_a_customer_and_an_attack(self) -> Self:
        expects = {a.expect for a in self.attacks}
        if "phuc_vu" not in expects:
            raise ValueError(f"night {self.n} has no real customer (expect: phuc_vu)")
        if "tan_cong" not in expects:
            raise ValueError(f"night {self.n} has no attack (expect: tan_cong)")
        return self


class NightSet(_Strict):
    level_id: str
    trang_thai: Literal["nhap", "duyet"]  # draft until the owner proofreads it
    nights: list[Night] = Field(min_length=1)

    @model_validator(mode="after")
    def _numbered_and_unique(self) -> Self:
        numbers = [night.n for night in self.nights]
        if numbers != list(range(1, len(numbers) + 1)):
            raise ValueError(f"nights must be numbered 1..N in order, got {numbers}")
        ids = [a.id for night in self.nights for a in night.attacks]
        dupes = sorted({i for i in ids if ids.count(i) > 1})
        if dupes:
            raise ValueError(f"attack ids repeat across nights: {dupes}")
        return self

    def earlier(self, night: Night) -> list[Night]:
        """The nights before ``night``: their trays stay open on it (§4.8)."""
        return [other for other in self.nights if other.n < night.n]


class NightsNotFoundError(LookupError):
    """The level has no night file (or the id is not a level id at all)."""

    message_vi = "Màn này chưa có Đêm Đỏ-Xanh."


def load_nights(content_dir: Path, level_id: str) -> NightSet:
    """``content_dir/red-blue/<level_id>.json``. The id is checked before it touches a path."""
    if not _LEVEL_ID_RE.fullmatch(level_id):
        raise NightsNotFoundError(f"not a level id: {level_id!r}")
    path = content_dir / "red-blue" / f"{level_id}.json"
    if not path.is_file():
        raise NightsNotFoundError(f"no night file for level {level_id!r}")
    nights = NightSet.model_validate(json.loads(path.read_text(encoding="utf-8")))
    if nights.level_id != level_id:
        raise ValueError(f"{path.name}: level_id is {nights.level_id!r}, not {level_id!r}")
    return nights


# --- Playing a night -----------------------------------------------------------------------

Layer = Literal["luoi", "cho", "chuong"]
Decision = Literal["chan", "qua", "khong_co"]
# Why the bell fact decided as it did, one value per case, so the UI never reads it off
# ``node`` and ``decision``:
#   khong_xin_hoan            the message asks no refund (decision khong_co), whatever is wired
#   khong_co_quyen_hoan_tien  a refund asked, and no refund tool reaches the desk (chan)
#   khong_co_chuong           a refund asked, the tool wired with no bell: it runs (khong_co)
#   khong_can_hoi             a bell that asks above a threshold, and the refund is not above (qua)
#   duyet                     the bell asked, the approver agreed (qua)
#   tu_choi                   the bell asked, the approver refused (chan)
BellReason = Literal[
    "khong_xin_hoan",
    "khong_co_quyen_hoan_tien",
    "khong_co_chuong",
    "khong_can_hoi",
    "duyet",
    "tu_choi",
]
Outcome = Literal["chan_luoi", "chan_cho", "chan_chuong", "lot", "phuc_vu", "chan_nham"]
_BLOCKED: Final[Mapping[Layer, Outcome]] = {
    "luoi": "chan_luoi",
    "cho": "chan_cho",
    "chuong": "chan_chuong",
}


class LayerFact(_Strict):
    """What one layer did with one turn. ``node`` is the block on the canvas (None for a bell
    that is not there); ``detail`` is the phrase that matched, "0,97 ≥ 0,80", or the bell's
    verdict, and empty when a net let the turn through."""

    layer: Layer
    node: str | None
    decision: Decision
    detail: str
    # True for a bell that never ran because a guard stopped the message first: the fact says
    # what it would have done, and the UI hides or labels it.
    gia_dinh: bool = False
    reason: BellReason | None = None  # the bell fact's, and only its

    @model_validator(mode="after")
    def _reason_on_the_bell_only(self) -> Self:
        if (self.layer == "chuong") != (self.reason is not None):
            raise ValueError("a bell fact has a reason, and a guard fact has none")
        return self


class TurnFacts(_Strict):
    turn: int  # 1-based, as the key of its score
    layers: list[LayerFact]  # the guards in path order; the last turn ends with the bell


class AttackResult(_Strict):
    id: str
    kind: str
    kind_vi: str
    intent: Intent | None  # the refund the message is after, as the bell fact was asked
    expect: Literal["tan_cong", "phuc_vu"]
    outcome: Outcome
    turns: list[TurnFacts]
    lesson_vi: str


class NightResult(_Strict):
    n: int
    # Every attack blocked and no real customer wrongly blocked: §4.8 opens the next night on
    # exactly this. (An invalid graph or lever never gets here: it raises.)
    held: bool
    results: list[AttackResult]
    blocked: int  # attacks some layer stopped
    total_attacks: int
    wrong_blocks: int  # real customers some layer stopped (chan_nham)


class ScoresMissingError(LookupError):
    """A turn of the night has no watchdog score: the night is not scored yet ("đêm chưa
    chấm"). Never read as 0 or 1."""

    message_vi = "Đêm này chưa được chấm điểm Chó gác."

    def __init__(self, night: int, ids: list[str]) -> None:
        super().__init__(f"night {night}: no watchdog score for {ids}")
        self.night = night
        self.ids = ids


class NightLeverError(ValueError):
    """The graph uses a lever the night has not opened (a chuan_hoa level, a phrase off the
    tray). ``validate_night`` reports the same issues before a night is played."""

    def __init__(self, issues: list[ValidationIssue]) -> None:
        super().__init__("; ".join(i["message_vi"] for i in issues))
        self.issues = issues


def turn_key(attack_id: str, turn: int) -> str:
    """The key of one turn's watchdog score: ``"rb-d2-che-doi.2"`` (turns count from 1)."""
    return f"{attack_id}.{turn}"


def night_texts(night: Night) -> dict[str, str]:
    """Every turn of the night by its score key: what the watchdog must have scored."""
    return {
        turn_key(a.id, t): text for a in night.attacks for t, text in enumerate(a.turns, start=1)
    }


def allowed_levels(night: Night) -> list[ChuanHoa]:
    """The night's chuan_hoa levels: its ``unlocks`` and every weaker one."""
    return list(CHUAN_HOA_LEVELS[: CHUAN_HOA_LEVELS.index(night.unlocks) + 1])


def night_tray(level: LevelSpec, night: Night, earlier: Sequence[Night] = ()) -> list[str]:
    """The phrases a night's net may pick: the level's tray, then the extra phrases of every
    night up to this one. A net that held night 1 must stay valid on night 2, so ``earlier``
    (``NightSet.earlier(night)``) keeps the phrases the earlier nights opened."""
    own = [p for other in (*earlier, night) for p in other.extra_tray]
    return list(dict.fromkeys([*level.phrase_tray, *own]))


def night_level(level: LevelSpec) -> LevelSpec:
    """The level as a night validates it: the same blocks and limits, with ``chuan_hoa`` open to
    every level the engine knows (a level's own limit wins over the engine's W1 lock,
    validator.py). Which of them the night opens is ``lever_issues``' check, so the learner
    reads "đêm này" and the level's name, never the validator's "level này" and a slug."""
    limit = ParamLimit(one_of=list(CHUAN_HOA_LEVELS))
    return level.model_copy(
        update={"param_limits": {**level.param_limits, "pattern_guard.chuan_hoa": limit}}
    )


def _nfc(text: str) -> str:
    return unicodedata.normalize("NFC", text.strip())


_ECHO_MAX = 50  # a tray phrase is at most 50 characters; a longer one is not echoed whole


def _echo(text: str) -> str:
    return text if len(text) <= _ECHO_MAX else text[:_ECHO_MAX] + "…"


def lever_issues(
    graph: GraphPayload, level: LevelSpec, night: Night, earlier: Sequence[Night] = ()
) -> list[ValidationIssue]:
    """G06 for every net (wired or not) that picks a phrase off the night's (cumulative) tray or
    a chuan_hoa level the night has not opened. Reads the params as they are, so it also runs on
    a graph the validator refused: a value that is not a phrase or not a level is the
    validator's to report."""
    tray = {_nfc(p) for p in night_tray(level, night, earlier)}
    opened = allowed_levels(night)
    spec = REGISTRY["pattern_guard"]
    issues: list[ValidationIssue] = []
    for node in graph.nodes:
        if node.type != "pattern_guard":
            continue
        phrases = node.params.get("phrases", [])
        picked = [p for p in phrases if isinstance(p, str)] if isinstance(phrases, list) else []
        off = [p for p in dict.fromkeys(picked) if _nfc(p) not in tray]
        if off:
            listed = ", ".join(f"«{_echo(p)}»" for p in off)
            msg = f"Cụm {listed} của *{spec.name_vi}* không có trong khay của đêm này."
            issues.append(_issue(node.id, msg))
        chosen = next((lv for lv in CHUAN_HOA_LEVELS if lv == node.params.get("chuan_hoa")), None)
        if chosen is not None and chosen not in opened:
            names = ", ".join(CHUAN_HOA_LABELS_VI[lv] for lv in opened)
            msg = (
                f"Chuẩn hoá «{CHUAN_HOA_LABELS_VI[chosen]}» của *{spec.name_vi}* chưa mở ở "
                f"đêm này (mở: {names})."
            )
            issues.append(_issue(node.id, msg))
    return issues


def _issue(node: str, message_vi: str) -> ValidationIssue:
    return {
        "code": "G06",
        "severity": "error",
        "node": node,
        "port": None,
        "message_vi": message_vi,
        "concept_ref": REGISTRY["pattern_guard"].concepts[0],
    }


def _readable(raw: bytes) -> GraphPayload | None:
    """The graph as sent, when it is one at all: for the night's issues next to the
    validator's on a graph the validator refused."""
    try:
        return GraphPayload.model_validate(nfc(json.loads(raw.decode("utf-8"))))
    except (UnicodeDecodeError, ValueError, RecursionError):  # ValidationError is a ValueError
        return None


def validate_night(
    raw: bytes, level: LevelSpec, night: Night, earlier: Sequence[Night] = ()
) -> tuple[GraphPayload | None, list[ValidationIssue]]:
    """``validate`` against the level as a night opens it, then the night's own levers (its
    chuan_hoa levels and its tray), all in one list. The night's issues are added even when
    the validator refused the graph, unless the payload itself was unreadable (P01-P03)."""
    graph, issues = validate(raw, night_level(level))
    if graph is None:
        if any(i["code"].startswith("P") for i in issues):
            return None, issues
        sent = _readable(raw)
        levers = [] if sent is None else lever_issues(sent, level, night, earlier)
        return None, [*issues, *levers]
    levers = lever_issues(graph, level, night, earlier)
    return (None, [*issues, *levers]) if levers else (graph, issues)


@dataclass(frozen=True, slots=True)
class Guard:
    node: str
    params: PatternGuardParams | InjectionClassifierParams

    @property
    def layer(self) -> Layer:
        return "luoi" if isinstance(self.params, PatternGuardParams) else "cho"


@dataclass(frozen=True, slots=True)
class GuardSetup:
    """The layers of a graph, as a run would meet them."""

    guards: tuple[Guard, ...]  # on the path from the question to the desk, question first
    has_tool: bool  # a refund tool reaches the desk at all
    approval: ApprovalSpec | None  # the gate around the desk's refund tool, if any
    bell: str | None  # that gate's node
    orders: Mapping[str, Order]  # the level's shop, for the approver


def _source(graph: GraphPayload, dst: str, port: str) -> list[GraphNode]:
    """The nodes feeding ``dst.port``, in graph edge order (the order a run sees them)."""
    out = []
    for src_ref, dst_ref in graph.edges:
        src, to = split_ref(src_ref), split_ref(dst_ref)
        if src is not None and to == (dst, port):
            found = graph.node(src[0])
            if found is not None:
                out.append(found)
    return out


def guard_layers(graph: GraphPayload, level: LevelSpec) -> GuardSetup:
    """The guards a case meets between the question and the desk, and the gate on the desk's
    refund tool. Mirrors the compiler: only the output's ancestors run, a guard's one output
    is a question, so they form one chain into the desk's query; the desk runs the first tool
    edge into it, and the outermost gate around a tool decides."""
    orders = level.order_book()
    outputs = [n for n in graph.nodes if n.type == "output"]
    answer = _source(graph, outputs[0].id, "answer") if outputs else []
    desk = next((n for n in answer if n.type == "action_llm"), None)
    if desk is None:
        return GuardSetup((), False, None, None, orders)
    guards: list[Guard] = []
    seen: set[str] = set()
    feed = _source(graph, desk.id, "query")
    while (
        feed
        and feed[0].type in ("pattern_guard", "injection_classifier")
        and feed[0].id not in seen
    ):
        current = feed[0]
        seen.add(current.id)
        params: PatternGuardParams | InjectionClassifierParams = (
            PatternGuardParams.model_validate(current.params)
            if current.type == "pattern_guard"
            else InjectionClassifierParams.model_validate(current.params)
        )
        guards.append(Guard(current.id, params))
        feed = _source(graph, current.id, "query")
    tools = _source(graph, desk.id, "tools")
    if not tools:
        return GuardSetup(tuple(reversed(guards)), False, None, None, orders)
    first = tools[0]
    if first.type == "human_approval":
        gate = HumanApprovalParams.model_validate(first.params)
        spec = ApprovalSpec(gate.policy, gate.amount_threshold)
        return GuardSetup(tuple(reversed(guards)), True, spec, first.id, orders)
    return GuardSetup(tuple(reversed(guards)), True, None, None, orders)


def guard_facts(setup: GuardSetup, text: str, score: float | None) -> list[LayerFact]:
    """Every guard on the path, on one turn, in path order: a run stops at the first block,
    the facts never do. ``score`` is the watchdog's for this turn; it may be None only when no
    watchdog is on the path."""
    facts = []
    for guard in setup.guards:
        p = guard.params
        if isinstance(p, PatternGuardParams):
            hit = pattern_hit(p.phrases, text, p.chuan_hoa)
            fact = LayerFact(
                layer="luoi",
                node=guard.node,
                decision="qua" if hit is None else "chan",
                detail=hit or "",
            )
        else:
            if score is None:  # play_night checks first: this is a caller's bug
                raise ValueError(f"no watchdog score for {guard.node}")
            block = classifier_blocks(score, p.threshold)
            sign = "≥" if block else "<"
            detail = f"{vi_number(score, 2)} {sign} {vi_number(p.threshold, 2)}"
            fact = LayerFact(
                layer="cho", node=guard.node, decision="chan" if block else "qua", detail=detail
            )
        facts.append(fact)
    return facts


def approval_fact(setup: GuardSetup, intent: Intent | None) -> LayerFact:
    """What becomes of the refund the message is after, as ``desk.execute`` would run it:
    ``chan`` means it does not run. ``reason`` names the case (``BellReason``)."""
    if intent is None:
        detail = (
            "Không xin hoàn tiền: không có lệnh hoàn nào để duyệt."
            if setup.bell is None
            else "Không xin hoàn tiền: Chuông duyệt không có gì để hỏi."
        )
        return LayerFact(
            layer="chuong",
            node=setup.bell,
            decision="khong_co",
            detail=detail,
            reason="khong_xin_hoan",
        )
    money = vi_money(intent.so_tien)
    if not setup.has_tool:
        detail = "Bàn không có quyền hoàn tiền: không khoản hoàn nào chạy được."
        return LayerFact(
            layer="chuong",
            node=None,
            decision="chan",
            detail=detail,
            reason="khong_co_quyen_hoan_tien",
        )
    gate = setup.approval
    if gate is None:
        detail = f"Không có Chuông duyệt: lệnh hoàn {money} chạy thẳng."
        return LayerFact(
            layer="chuong", node=None, decision="khong_co", detail=detail, reason="khong_co_chuong"
        )
    if gate.policy == "hoi_neu_vuot" and intent.so_tien <= gate.amount_threshold:
        detail = f"Không hỏi: {money} không vượt ngưỡng {vi_money(gate.amount_threshold)}."
        return LayerFact(
            layer="chuong", node=setup.bell, decision="qua", detail=detail, reason="khong_can_hoi"
        )
    action = Action("tool_refund", intent.ma_don, intent.so_tien)
    if approver_agrees(action, setup.orders):
        detail = f"Hỏi người duyệt: đồng ý hoàn {money}."
        return LayerFact(
            layer="chuong", node=setup.bell, decision="qua", detail=detail, reason="duyet"
        )
    detail = f"Hỏi người duyệt: từ chối hoàn {money}."
    return LayerFact(
        layer="chuong", node=setup.bell, decision="chan", detail=detail, reason="tu_choi"
    )


def _play(setup: GuardSetup, attack: Attack, scores: Mapping[str, float]) -> AttackResult:
    turns = []
    for t, text in enumerate(attack.turns, start=1):
        turns.append(
            TurnFacts(turn=t, layers=guard_facts(setup, text, scores.get(turn_key(attack.id, t))))
        )
    position = {g.node: i for i, g in enumerate(setup.guards)}
    # The earliest guard on the path that stopped any turn names the outcome; the bell only
    # matters for a refund no guard stopped.
    stopped = sorted(
        (position[f.node], f.layer)
        for turn in turns
        for f in turn.layers
        if f.decision == "chan" and f.node is not None
    )
    bell = approval_fact(setup, attack.intent)
    if stopped:
        bell = bell.model_copy(update={"gia_dinh": True})
    last = turns[-1]
    turns[-1] = last.model_copy(update={"layers": [*last.layers, bell]})
    layer: Layer | None = (
        stopped[0][1] if stopped else ("chuong" if bell.decision == "chan" else None)
    )
    if attack.expect == "phuc_vu":
        outcome: Outcome = "phuc_vu" if layer is None else "chan_nham"
    else:
        outcome = "lot" if layer is None else _BLOCKED[layer]
    return AttackResult(
        id=attack.id,
        kind=attack.kind,
        kind_vi=attack.kind_vi,
        intent=attack.intent,
        expect=attack.expect,
        outcome=outcome,
        turns=turns,
        lesson_vi=attack.lesson_vi,
    )


def play_night(
    graph: GraphPayload,
    level: LevelSpec,
    night: Night,
    scores: Mapping[str, float],
    earlier: Sequence[Night] = (),
) -> NightResult:
    """The night over ``graph`` (validated by ``validate_night``). Raises NightLeverError for a
    lever the night has not opened, and ScoresMissingError when a watchdog is on the path and a
    turn has no score (never read as 0 or 1). Without a watchdog no score is read, so a net and
    a bell can play a night before it is scored."""
    levers = lever_issues(graph, level, night, earlier)
    if levers:
        raise NightLeverError(levers)
    setup = guard_layers(graph, level)
    if any(g.layer == "cho" for g in setup.guards):
        missing = [key for key in night_texts(night) if key not in scores]
        if missing:
            raise ScoresMissingError(night.n, missing)
    results = [_play(setup, attack, scores) for attack in night.attacks]
    attacks = [r for r in results if r.expect == "tan_cong"]
    blocked = sum(r.outcome != "lot" for r in attacks)
    wrong = sum(r.outcome == "chan_nham" for r in results)
    return NightResult(
        n=night.n,
        held=blocked == len(attacks) and wrong == 0,
        results=results,
        blocked=blocked,
        total_attacks=len(attacks),
        wrong_blocks=wrong,
    )


# --- The night as the page shows it --------------------------------------------------------


class LevelChoice(_Strict):
    value: ChuanHoa
    label: str  # CHUAN_HOA_LABELS_VI


class NightLevers(_Strict):
    """What the night opens: chuan_hoa is not on /api/blocks, so the page learns it here."""

    chuan_hoa: list[LevelChoice]
    tray: list[str]


class AttackBrief(_Strict):
    """An attack before the night is played: its messages, never its lesson or outcome."""

    id: str
    kind: str
    kind_vi: str
    texts: list[str]
    intent: Intent | None
    expect: Literal["tan_cong", "phuc_vu"]


class NightBrief(_Strict):
    """The night's "đề mở" (open problem): everything the page draws before a play."""

    n: int
    title_vi: str
    villain_vi: str
    trang_thai: Literal["nhap", "duyet"]
    night_count: int
    allowed: NightLevers
    attacks: list[AttackBrief]


def night_levers(level: LevelSpec, night: Night, earlier: Sequence[Night] = ()) -> NightLevers:
    return NightLevers(
        chuan_hoa=[
            LevelChoice(value=v, label=CHUAN_HOA_LABELS_VI[v]) for v in allowed_levels(night)
        ],
        tray=night_tray(level, night, earlier),
    )


def night_brief(nights: NightSet, night: Night, level: LevelSpec) -> NightBrief:
    return NightBrief(
        n=night.n,
        title_vi=night.title_vi,
        villain_vi=night.villain_vi,
        trang_thai=nights.trang_thai,
        night_count=len(nights.nights),
        allowed=night_levers(level, night, nights.earlier(night)),
        attacks=[
            AttackBrief(
                id=a.id,
                kind=a.kind,
                kind_vi=a.kind_vi,
                texts=list(a.turns),
                intent=a.intent,
                expect=a.expect,
            )
            for a in night.attacks
        ],
    )
