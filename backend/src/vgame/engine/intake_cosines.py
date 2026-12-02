"""Precomputed e5 cosines for Thư viện · Cổng nạp liệu (``library-intake``, design §3.3, §3.5).

``vgame-build-intake-cosines`` embeds every record of ``docs/content/intake`` (the 30 notices
and the 6 of the variant lot) in four forms, and the 10 case questions, with the same e5 model
and the same ``passage: ``/``query: `` prefixes as the Library index. It writes the rounded
cosines to ``frontend/app/features/library-intake/data/cosines.json``; the level grades in the
browser from that table, with 0 calls at play time.

Beside it, it writes ``content.json``: the records, the variant lot and the cases the browser
needs. A case keeps its question text only when it is visible (scenario §6): hidden and trap
questions never ship to the client, only their id, kind and answer. The frontend imports from
``features/library-intake/data/`` and never from ``docs/``.

The four forms of a record are what the learner's pipeline can store (scenario §4):

- ``raw``: the text as stored (an NFD twin stays NFD, mojibake stays mojibake);
- ``nfc``: Unicode NFC;
- ``masked``: personal data replaced by ``MASK``;
- ``nfc_masked``: NFC, then the mask.

Only cosines rounded to 4 places are written, never vectors, and the output is canonical (sorted
keys, compact): a rerun over the same content gives the same bytes. ``sha256`` hashes the
content files and the recipe below, so content edited without a rebuild fails the test that
compares the two (``tests/engine/test_intake_content.py``).

The model is loaded with ``local_files_only`` from a cache directory and never downloaded: in a
worktree, point ``--models-dir`` (or ``VGAME_E5_MODELS_DIR``) at a checkout's
``backend/.cache/engine/models``.
"""

import argparse
import hashlib
import json
import os
import re
import sys
import time
import unicodedata
from collections.abc import Sequence
from pathlib import Path
from typing import Any, Final, Literal, TypedDict, get_args

import numpy as np

from vgame.config import Settings
from vgame.engine.retrieval import E5_PASSAGE_PREFIX, E5_QUERY_PREFIX
from vgame.engine.types import Embedder

OUT_PATH: Final = (
    Path(__file__).resolve().parents[4]
    / "frontend"
    / "app"
    / "features"
    / "library-intake"
    / "data"
    / "cosines.json"
)
#: The client content file, next to the table (``--out``'s directory).
CONTENT_OUT_NAME: Final = "content.json"
CONTENT_FILES: Final = ("records.json", "variant.json", "questions.json")
MODELS_DIR_ENV: Final = "VGAME_E5_MODELS_DIR"

Variant = Literal["raw", "nfc", "masked", "nfc_masked"]
VARIANTS: Final[tuple[Variant, ...]] = get_args(Variant)

#: What a masked record shows in place of each piece of personal data.
MASK: Final = "[đã che]"
# Literal patterns only, written in the syntax Python and JavaScript read alike (ASCII classes,
# no ``\d`` or ``\w``, whose meaning differs): the level's TypeScript mask uses these very
# sources, and its parity test reads them from content.json.
# A phone number: 0 or +84, a mobile prefix 3/5/7/8/9, then the rest whole or grouped 4-3-3 or
# 3-3-4 with one kind of separator ("0912 345 678", "+84 912 345 678"); there is no check digit.
# A separator between any two digits is not allowed: "09 12 34 56 78" reads like a list of
# two-digit numbers ("điểm 08 09 10 07 08") and stays.
_PHONE: Final = re.compile(
    r"(?<![0-9+])(?:0|\+84[ .]?)[35789]"
    r"(?:[0-9]{8}|[0-9]{2}([ .])[0-9]{3}\1[0-9]{3}|[0-9]([ .])[0-9]{3}\2[0-9]{4})(?![0-9])"
)
# A CCCD: 12 digits, the first 3 a province code (001-096), the 4th the century and sex (0-3),
# written whole or in groups of 3 with one kind of separator ("001 204 000 123").
_CCCD: Final = re.compile(
    r"(?<![0-9])0(?:0[1-9]|[1-8][0-9]|9[0-6])"
    r"(?:[0-3][0-9]{8}|([ .])[0-3][0-9]{2}\1[0-9]{3}\1[0-9]{3})(?![0-9])"
)
_EMAIL: Final = re.compile(r"[A-Za-z0-9_.+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+")
#: The mask applies these in this order.
MASK_PATTERNS: Final = {"email": _EMAIL, "cccd": _CCCD, "phone": _PHONE}

#: The passage a record embeds as (``str.format`` over the record's fields).
PASSAGE_TEMPLATE: Final = "{tieu_de}\n{noi_dung}"
NORMAL_FORM: Final = "NFC"
DECIMALS: Final = 4

#: Everything besides the content that decides the numbers. Part of ``sha256``: change the
#: passage template, the e5 prefixes, the NFC form, the mask (its token, patterns or order), the
#: variants or the rounding, and the committed table is stale.
RECIPE: Final = json.dumps(
    {
        "v": 3,
        "passage": PASSAGE_TEMPLATE,
        "prefixes": {"passage": E5_PASSAGE_PREFIX, "query": E5_QUERY_PREFIX},
        "prefixed_by": "the embedder, after the variant's text is made",
        "normal_form": NORMAL_FORM,
        "mask": {"token": MASK, "order": list(MASK_PATTERNS)}
        | {name: p.pattern for name, p in MASK_PATTERNS.items()},
        "variants": list(VARIANTS),
        "round": DECIMALS,
    },
    ensure_ascii=False,
    sort_keys=True,
)


class Record(TypedDict):
    id: str
    tieu_de: str
    noi_dung: str
    ngay_ban_hanh: str | None
    hieu_luc_den: str | None
    nguon: str


class Case(TypedDict):
    id: str
    kind: Literal["visible", "hidden", "trap"]
    question: str
    answer_id: str


class Intake(TypedDict):
    records: list[Record]
    variant: list[Record]
    cases: list[Case]


def intake_dir(content_dir: Path | None = None) -> Path:
    return (content_dir or Settings(_env_file=None).content_dir) / "intake"


def load_intake(directory: Path) -> Intake:
    """The three content files as written; their shape is pinned by the content tests."""

    def read(name: str, key: str) -> Any:
        return json.loads((directory / name).read_text(encoding="utf-8"))[key]

    return {
        "records": read("records.json", "records"),
        "variant": read("variant.json", "records"),
        "cases": read("questions.json", "cases"),
    }


def content_sha256(directory: Path) -> str:
    """The content files' bytes, each after its name, then the recipe."""
    digest = hashlib.sha256()
    for name in CONTENT_FILES:
        digest.update(name.encode() + b"\0")
        digest.update((directory / name).read_bytes() + b"\0")
    digest.update(RECIPE.encode())
    return digest.hexdigest()


def mask_pii(text: str) -> str:
    for pattern in MASK_PATTERNS.values():
        text = pattern.sub(MASK, text)
    return text


def passage(record: Record) -> str:
    return PASSAGE_TEMPLATE.format(tieu_de=record["tieu_de"], noi_dung=record["noi_dung"])


def variant_text(record: Record, variant: Variant) -> str:
    text = passage(record)
    if variant in ("nfc", "nfc_masked"):
        text = unicodedata.normalize(NORMAL_FORM, text)
    if variant in ("masked", "nfc_masked"):
        text = mask_pii(text)
    return text


Table = dict[str, dict[str, dict[str, float]]]


def build_table(intake: Intake, embedder: Embedder) -> Table:
    """``{case_id: {record_id: {variant: cosine}}}``. Each distinct text is embedded once (a
    record without personal data has ``masked == raw``, and tb-12 arrives twice)."""
    texts: dict[tuple[str, Variant], str] = {}
    for record in [*intake["records"], *intake["variant"]]:
        for variant in VARIANTS:
            text = variant_text(record, variant)
            if texts.setdefault((record["id"], variant), text) != text:
                raise ValueError(f"{record['id']} arrives twice with different text")
    distinct = sorted(set(texts.values()))
    passages = embedder.embed_passages(distinct)
    queries = embedder.embed_queries([case["question"] for case in intake["cases"]])
    cosines = np.asarray(queries, dtype=np.float64) @ np.asarray(passages, dtype=np.float64).T
    row = {text: i for i, text in enumerate(distinct)}
    table: Table = {}
    for c, case in enumerate(intake["cases"]):
        by_record: dict[str, dict[str, float]] = {}
        for (record_id, variant), text in texts.items():
            value = round(float(cosines[c, row[text]]), DECIMALS)
            by_record.setdefault(record_id, {})[variant] = value
        table[case["id"]] = by_record
    return table


def render(sha256: str, model: str, table: Table) -> str:
    """Canonical JSON: sorted keys, no spaces, one trailing newline."""
    body = {"sha256": sha256, "model": model, "cases": table}
    return json.dumps(body, ensure_ascii=False, sort_keys=True, separators=(",", ":")) + "\n"


def build(directory: Path, embedder: Embedder) -> str:
    """The file's whole text for the content in ``directory``."""
    table = build_table(load_intake(directory), embedder)
    return render(content_sha256(directory), embedder.model_id, table)


def client_case(case: Case) -> dict[str, str]:
    """What the browser may know of a case: the question text only when it is visible."""
    shipped = {"id": case["id"], "kind": case["kind"], "answer_id": case["answer_id"]}
    if case["kind"] == "visible":
        shipped["question"] = case["question"]
    return shipped


def build_content(directory: Path) -> str:
    """``content.json``'s whole text: canonical like the table and pinned to the same sha256.
    Records keep their order (tb-07 before its twin, tb-12 twice): the pipeline reads them in
    the order they arrive. ``mask`` carries the patterns' sources for the TypeScript mask's
    parity test."""
    intake = load_intake(directory)
    body = {
        "sha256": content_sha256(directory),
        "records": intake["records"],
        "variant": intake["variant"],
        "cases": [client_case(case) for case in intake["cases"]],
        "mask": {"token": MASK} | {name: p.pattern for name, p in MASK_PATTERNS.items()},
    }
    return json.dumps(body, ensure_ascii=False, sort_keys=True, separators=(",", ":")) + "\n"


def main(argv: Sequence[str] | None = None, *, embedder: Embedder | None = None) -> int:
    """``vgame-build-intake-cosines``. ``embedder`` is for tests only (no model, no cache)."""
    settings = Settings(_env_file=None)
    default_models = Path(os.environ.get(MODELS_DIR_ENV) or settings.engine_cache_dir / "models")
    parser = argparse.ArgumentParser(
        prog="vgame-build-intake-cosines",
        description="Precompute the e5 cosines of Cổng nạp liệu (cases x record variants).",
    )
    parser.add_argument("--content", type=Path, default=intake_dir(settings.content_dir))
    parser.add_argument(
        "--out",
        type=Path,
        default=OUT_PATH,
        help=f"default: {OUT_PATH}; {CONTENT_OUT_NAME} is written beside it",
    )
    parser.add_argument(
        "--models-dir",
        type=Path,
        default=default_models,
        help=f"the fastembed cache holding the e5 model, never downloaded; env {MODELS_DIR_ENV}",
    )
    args = parser.parse_args(argv)

    if embedder is None:
        os.environ["HF_HUB_OFFLINE"] = "1"  # belt and braces with local_files_only
        try:
            from vgame.engine.retrieval import FastEmbedder
        except ImportError:  # pragma: no cover - the "models" group is missing
            print("fastembed is missing: run `uv sync` (dev includes models).", file=sys.stderr)
            return 1
        print(f"Loading {settings.embed_model} from {args.models_dir} (local files only)")
        try:
            embedder = FastEmbedder(settings.embed_model, args.models_dir, local_files_only=True)
        except Exception as exc:  # fastembed raises several types for a missing model
            print(f"Could not load the model offline: {type(exc).__name__}", file=sys.stderr)
            return 1

    started = time.perf_counter()
    text = build(args.content, embedder)
    out: Path = args.out
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(text, encoding="utf-8")
    print(f"{out}: {len(text.encode())} bytes in {time.perf_counter() - started:.1f} s")
    content = build_content(args.content)
    content_out = out.parent / CONTENT_OUT_NAME
    content_out.write_text(content, encoding="utf-8")
    print(f"{content_out}: {len(content.encode())} bytes")
    return 0


if __name__ == "__main__":  # pragma: no cover
    raise SystemExit(main())
