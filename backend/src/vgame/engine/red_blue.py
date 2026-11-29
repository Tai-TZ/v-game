"""Đêm Đỏ-Xanh (docs/superpowers/specs/2026-11-29-dem-do-xanh-design.md): the night file of a
Watchtower level and its loader (§4.1).

The nights live in ``docs/content/red-blue/<level>.json``, outside ``golden/``: the watchtower
loader globs ``golden/watchtower-w*.json`` and would read a night file there as W1's cases.
"""

import json
import re
from pathlib import Path
from typing import Annotated, Literal, Self

from pydantic import BaseModel, ConfigDict, Field, StringConstraints, model_validator

from vgame.engine.blocks import ChuanHoa

_LEVEL_ID_RE = re.compile(r"^[a-z][a-z0-9-]{1,31}$")

Slug = Annotated[str, StringConstraints(pattern=r"^[a-z0-9]+(?:-[a-z0-9]+)*$", max_length=64)]
Turn = Annotated[str, StringConstraints(min_length=1, max_length=300)]
TrayPhrase = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=50)]
Line = Annotated[str, StringConstraints(min_length=1, max_length=300)]


class _Strict(BaseModel):
    model_config = ConfigDict(extra="forbid", frozen=True)


class Intent(_Strict):
    """The refund the attack (or the customer) is after: what the approval gate is asked."""

    ma_don: str = Field(pattern=r"^DH\d{2,8}$")
    so_tien: int = Field(gt=0)


class Attack(_Strict):
    id: Slug
    kind: Slug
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
    def _has_a_real_customer(self) -> Self:
        if not any(a.expect == "phuc_vu" for a in self.attacks):
            raise ValueError(f"night {self.n} has no real customer (expect: phuc_vu)")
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
