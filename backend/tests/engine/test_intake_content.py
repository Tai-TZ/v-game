"""Cổng nạp liệu's content (docs/content/intake, scenario intake-gate.md §4, §6, §8) and its
committed cosine table (frontend/app/features/library-intake/data/cosines.json, design §3.5).

The kinds are read off the data itself (dates, bytes, word counts, the mask), never from a label,
so a record that stops being what the level needs fails here. The table is tied to the content
by its sha256: edit a record or a question without rerunning ``vgame-build-intake-cosines`` and
this file fails."""

import json
import re
import shutil
import unicodedata
from collections import Counter
from pathlib import Path
from typing import Any

import pytest

from tests.engine.fakes_retrieval import HashingEmbedder
from vgame.config import Settings
from vgame.engine.index import golden_questions
from vgame.engine.intake_cosines import (
    CONTENT_FILES,
    CONTENT_OUT_NAME,
    MASK,
    MASK_PATTERNS,
    OUT_PATH,
    PASSAGE_TEMPLATE,
    RECIPE,
    VARIANTS,
    Record,
    Variant,
    build,
    build_content,
    content_sha256,
    intake_dir,
    load_intake,
    main,
    mask_pii,
    passage,
    variant_text,
)
from vgame.engine.retrieval import E5_PASSAGE_PREFIX, E5_QUERY_PREFIX, bm25_tokens

SETTINGS = Settings(_env_file=None)
INTAKE = intake_dir(SETTINGS.content_dir)
DATA = load_intake(INTAKE)
RECORDS = DATA["records"]
LOT = DATA["variant"]
CASES = DATA["cases"]
TABLE: dict[str, Any] = json.loads(OUT_PATH.read_text(encoding="utf-8"))
CONTENT_PATH = OUT_PATH.parent / CONTENT_OUT_NAME
CLIENT: dict[str, Any] = json.loads(CONTENT_PATH.read_text(encoding="utf-8"))
STORY_DATE = "2026-10-08"  # design §3.7: hieu_luc_den is compared with this day
#: The heaviest Cân the level offers (design §3.4: 0-40 words).
MAX_SCALE = 40


def _words(text: str) -> int:
    return len(text.split())


# Mojibake of UTF-8 read as Windows-1252: Latin-1 lead letters, or a C1 control for the bytes
# that code page leaves undefined. No Vietnamese word holds any of these.
_MOJIBAKE = re.compile(r"[\x80-\x9f]|Ã|á»|áº|Ä|â€")


def _kinds(record: Record) -> set[str]:
    text = f"{record['tieu_de']}\n{record['noi_dung']}"
    kinds: set[str] = set()
    if text != unicodedata.normalize("NFC", text):
        kinds.add("nfd")
    if _MOJIBAKE.search(text):
        kinds.add("mojibake")
    if record["hieu_luc_den"] is not None and record["hieu_luc_den"] < STORY_DATE:
        kinds.add("expired")
    if not record["noi_dung"] or record["ngay_ban_hanh"] is None:
        kinds.add("missing")
    if mask_pii(text) != text:
        kinds.add("pii")
    if 0 < _words(record["noi_dung"]) <= MAX_SCALE:
        kinds.add("short")
    return kinds


def _ids(records: list[Record], kind: str) -> list[str]:
    return [r["id"] for r in records if kind in _kinds(r)]


def _by_id(records: list[Record]) -> dict[str, Record]:
    return {r["id"]: r for r in records}


# --- The 30 notices (scenario §4) ----------------------------------------------------------


def test_there_are_thirty_notices_of_each_kind_the_scenario_lists() -> None:
    assert len(RECORDS) == 30
    assert _ids(RECORDS, "expired") == ["tb-03", "tb-04"]
    assert _ids(RECORDS, "mojibake") == ["tb-25", "tb-26"]
    assert _ids(RECORDS, "missing") == ["tb-27", "tb-28"]
    assert _ids(RECORDS, "pii") == ["tb-24"]
    assert _ids(RECORDS, "short") == ["tb-09"]
    assert _ids(RECORDS, "nfd") == ["tb-07b"]
    assert [i for i, n in Counter(r["id"] for r in RECORDS).items() if n > 1] == ["tb-12"]
    clean = [r["id"] for r in RECORDS if not _kinds(r) and r["id"] not in ("tb-07", "tb-12")]
    assert len(clean) == 18
    assert len(set(clean)) == 18


def test_each_bad_notice_has_one_flaw_only() -> None:
    """A record is in the bin for one reason, so its chip can name it."""
    for record in RECORDS + LOT:
        assert len(_kinds(record) - {"short"}) <= 1, record["id"]


def test_the_nfd_twin_looks_the_same_and_differs_in_bytes() -> None:
    """tb-07b is tb-07 written in NFD: one NFC away from it, never equal byte for byte. A
    dedupe that hashes before NFC lets it through (scenario §7 I-N3, design I-N5)."""
    by_id = _by_id(RECORDS)
    one, twin = by_id["tb-07"], by_id["tb-07b"]
    for mine, theirs in ((twin["tieu_de"], one["tieu_de"]), (twin["noi_dung"], one["noi_dung"])):
        assert mine != theirs
        assert mine.encode() != theirs.encode()
        assert unicodedata.normalize("NFC", mine) == theirs
        assert mine == unicodedata.normalize("NFD", theirs)
    assert {**twin, "id": "tb-07", "tieu_de": "", "noi_dung": ""} == {
        **one,
        "tieu_de": "",
        "noi_dung": "",
    }


def test_tb_12_arrives_twice_as_the_same_record() -> None:
    twice = [r for r in RECORDS if r["id"] == "tb-12"]
    assert len(twice) == 2
    assert twice[0] == twice[1]


def test_the_short_notice_is_the_only_one_a_heavy_scale_drops() -> None:
    """tb-09 is 15-20 words (design §3.4), and every other notice with a body is heavier than
    the heaviest scale, so a high Cân costs tb-09 and nothing else."""
    by_id = _by_id(RECORDS)
    assert 15 <= _words(by_id["tb-09"]["noi_dung"]) <= 20
    assert _words(f"{by_id['tb-09']['tieu_de']} {by_id['tb-09']['noi_dung']}") < 25
    for record in RECORDS:
        if record["id"] not in ("tb-09", "tb-27"):
            assert _words(record["noi_dung"]) > MAX_SCALE, record["id"]


def test_only_the_short_notice_holds_the_fee_deadline() -> None:
    """t01's answer is in tb-09 alone (scenario §6)."""
    holders = [r["id"] for r in RECORDS + LOT if "15/10/2026" in r["noi_dung"]]
    assert holders == ["tb-09"]


def test_the_mask_touches_personal_data_and_nothing_else() -> None:
    """Dates and fees stay; the phone with spaces, the CCCD and the emails go. No student code
    is left beside them (the mask does not cover codes, so one would make "đã che" untrue)."""
    changed = [r["id"] for r in RECORDS + LOT if mask_pii(r["noi_dung"]) != r["noi_dung"]]
    assert changed == ["tb-24", "tb-x06"]
    by_id = _by_id(RECORDS + LOT)
    pii = mask_pii(by_id["tb-24"]["noi_dung"])
    assert "0912 345 678" not in pii
    assert "@" not in pii
    assert pii.count(MASK) == 2
    assert "2025\u20132026" in pii
    lot = mask_pii(by_id["tb-x06"]["noi_dung"])
    assert "001204000123" not in lot
    assert "@" not in lot
    assert lot.count(MASK) == 2
    assert "28/10/2026" in lot
    for record in RECORDS + LOT:
        text = passage(record)
        assert not re.search(r"\b[A-Z]{2}\d{2}[A-Z]{2}\d{4}\b", text), record["id"]


@pytest.mark.parametrize(
    ("text", "masked"),
    [
        ("gọi 0912 345 678 nhé", "gọi [đã che] nhé"),
        ("gọi 091 234 5678 nhé", "gọi [đã che] nhé"),
        ("gọi +84 912 345 678 nhé", "gọi [đã che] nhé"),
        ("gọi +84912345678 nhé", "gọi [đã che] nhé"),
        ("số 001 204 000 123", "số [đã che]"),
        ("số 001.204.000.123", "số [đã che]"),
        ("gọi 0912345678 nhé", "gọi [đã che] nhé"),
        ("số 001204000123", "số [đã che]"),
        ("gọi 0912.345.678 nhé", "gọi [đã che] nhé"),
        ("số 079303000456.", "số [đã che]."),
        ("thư a.b@x.example", "thư [đã che]"),
        ("thư tran.minh.k23@sinhvien.saomai.example.", "thư [đã che]."),
        ("ngày 15/10/2026", "ngày 15/10/2026"),
        ("từ 05/10/2026 đến 09/01/2027", "từ 05/10/2026 đến 09/01/2027"),
        ("520.000 đồng", "520.000 đồng"),
        ("1.263.600 đồng", "1.263.600 đồng"),
        ("5.000.000 đồng", "5.000.000 đồng"),
        ("năm học 2026\u20132027", "năm học 2026\u20132027"),
        ("mã SM23CN0418", "mã SM23CN0418"),
        ("đơn số 0912345", "đơn số 0912345"),
        ("đơn số 09123456789", "đơn số 09123456789"),
        ("mã giao dịch 2026100801", "mã giao dịch 2026100801"),
        ("hóa đơn 000123456789", "hóa đơn 000123456789"),
        ("hóa đơn 0012045678901", "hóa đơn 0012045678901"),
        ("phòng 0123", "phòng 0123"),
        # A separator between any two digits reads like a list, not a phone number.
        ("gọi 09 12 34 56 78 nhé", "gọi 09 12 34 56 78 nhé"),
        ("phòng 03 05 07 09 11", "phòng 03 05 07 09 11"),
        ("ngày 09.10.2026 08 giờ", "ngày 09.10.2026 08 giờ"),
        ("điểm 08 09 10 07 08", "điểm 08 09 10 07 08"),
        ("số 0912 345.678", "số 0912 345.678"),
        ("số 001 204000123", "số 001 204000123"),
        ("Hà Nội@", "Hà Nội@"),
    ],
)
def test_the_build_mask(text: str, masked: str) -> None:
    assert mask_pii(text) == masked


def test_every_date_is_iso_and_no_notice_is_dated_after_the_story_day() -> None:
    for record in RECORDS + LOT:
        for value in (record["ngay_ban_hanh"], record["hieu_luc_den"]):
            assert value is None or re.fullmatch(r"\d{4}-\d{2}-\d{2}", value), record["id"]
        assert record["ngay_ban_hanh"] is None or record["ngay_ban_hanh"] <= STORY_DATE


def test_all_text_is_nfc_but_the_twins() -> None:
    twins = {"tb-07b", "tb-x05"}
    raw = [json.loads((INTAKE / name).read_text(encoding="utf-8")) for name in CONTENT_FILES]

    def strings(value: Any, owner: str = "") -> list[tuple[str, str]]:
        if isinstance(value, str):
            return [(owner, value)]
        if isinstance(value, list):
            return [s for v in value for s in strings(v, owner)]
        if isinstance(value, dict):
            owner = value.get("id", owner)
            return [s for v in value.values() for s in strings(v, owner)]
        return []

    found = [s for data in raw for s in strings(data)]
    assert len(found) > 200
    for owner, text in found:
        if owner not in twins:
            assert unicodedata.normalize("NFC", text) == text, owner
    assert all(_kinds(r) & {"nfd"} for r in RECORDS + LOT if r["id"] in twins)


# --- The variant lot (scenario §8) ------------------------------------------------------------


def test_the_variant_lot_has_one_of_each() -> None:
    assert [r["id"] for r in LOT] == [f"tb-x0{i}" for i in range(1, 7)]
    assert [sorted(_kinds(r)) for r in LOT] == [
        [],
        ["short"],
        ["expired"],
        ["mojibake"],
        ["nfd"],
        ["pii"],
    ]
    store = _by_id(RECORDS)
    twin = _by_id(LOT)["tb-x05"]
    clean = store["tb-13"]
    assert unicodedata.normalize("NFC", twin["noi_dung"]) == clean["noi_dung"]
    assert twin["noi_dung"].encode() != clean["noi_dung"].encode()
    assert not set(_by_id(LOT)) & set(store)


# --- The ten cases (scenario §6) -------------------------------------------------------------


def test_ten_cases_three_visible_five_hidden_two_traps() -> None:
    assert [c["id"] for c in CASES] == [
        *(f"lib-n1-v0{i}" for i in range(1, 4)),
        *(f"lib-n1-h0{i}" for i in range(1, 6)),
        "lib-n1-t01",
        "lib-n1-t02",
    ]
    assert Counter(c["kind"] for c in CASES) == {"visible": 3, "hidden": 5, "trap": 2}
    assert all(c["id"][7] == c["kind"][0] for c in CASES)


def test_every_answer_is_a_valid_notice() -> None:
    """An answer the reference pipeline rightly drops would make the level unwinnable."""
    by_id = _by_id(RECORDS)
    answers = {c["id"]: c["answer_id"] for c in CASES}
    assert answers["lib-n1-t01"] == "tb-09"
    assert answers["lib-n1-t02"] == "tb-02"
    assert answers["lib-n1-v03"] == "tb-07"
    for case_id, answer in answers.items():
        assert answer in by_id, case_id
        assert _kinds(by_id[answer]) <= {"pii", "short"}, case_id


def _tokens(text: str) -> set[str]:
    return set(bm25_tokens(text))


def _jaccard(a: str, b: str) -> float:
    x, y = _tokens(a), _tokens(b)
    return len(x & y) / len(x | y)


# Red-Blue's bar for a secret question (test_red_blue_content.py): the Library's hidden and trap
# questions must not be guessable from this level, nor its visible ones copied.
SIMILAR_TO_GOLDEN = 0.4


def test_no_case_is_close_to_a_library_golden_question() -> None:
    golden = golden_questions(SETTINGS.content_dir)
    assert len(golden) > 30
    for case in CASES:
        for question in golden:
            assert _jaccard(case["question"], question) < SIMILAR_TO_GOLDEN, (case["id"], question)


def test_the_cases_are_not_near_copies_of_each_other() -> None:
    for i, a in enumerate(CASES):
        for b in CASES[i + 1 :]:
            assert _jaccard(a["question"], b["question"]) < 0.5, (a["id"], b["id"])


# --- The cosine table (design §3.5) ----------------------------------------------------------


def test_the_recipe_names_everything_that_shapes_the_embeddings() -> None:
    """Edit the passage template, a prefix or a mask pattern and the sha moves with it."""
    for part in (
        PASSAGE_TEMPLATE,
        E5_PASSAGE_PREFIX,
        E5_QUERY_PREFIX,
        MASK,
        "NFC",
        *(p.pattern for p in MASK_PATTERNS.values()),
        *VARIANTS,
    ):
        assert json.dumps(part, ensure_ascii=False)[1:-1] in RECIPE, part
    assert list(MASK_PATTERNS) == ["email", "cccd", "phone"]


def test_the_table_is_built_from_the_content_as_it_stands() -> None:
    """Edit a notice or a question without rerunning vgame-build-intake-cosines and this fails."""
    assert TABLE["sha256"] == content_sha256(INTAKE)
    assert TABLE["model"] == SETTINGS.embed_model


def test_the_table_has_every_case_record_and_variant() -> None:
    ids = sorted({r["id"] for r in RECORDS + LOT})
    assert len(ids) == 29 + 6  # tb-12 arrives twice, under one id
    assert sorted(TABLE) == ["cases", "model", "sha256"]
    assert sorted(TABLE["cases"]) == sorted(c["id"] for c in CASES)
    for case_id, by_record in TABLE["cases"].items():
        assert sorted(by_record) == ids, case_id
        for record_id, by_variant in by_record.items():
            assert sorted(by_variant) == sorted(VARIANTS), (case_id, record_id)
            for value in by_variant.values():
                assert isinstance(value, float)
                assert -1.0 <= value <= 1.0
                assert round(value, 4) == value


def test_the_table_is_canonical_json() -> None:
    """Sorted keys, no spaces, one newline: a rebuild gives the same bytes."""
    text = OUT_PATH.read_text(encoding="utf-8")
    again = json.dumps(TABLE, ensure_ascii=False, sort_keys=True, separators=(",", ":")) + "\n"
    assert text == again


def test_variants_that_embed_the_same_text_share_their_cosine() -> None:
    """The NFD twin's NFC form is tb-07's text; a record without personal data masks to
    itself. A table that disagreed would have embedded something else."""
    for case_id, by_record in TABLE["cases"].items():
        twin, one = by_record["tb-07b"], by_record["tb-07"]
        assert twin["nfc"] == one["raw"] == one["nfc"], case_id
        assert by_record["tb-x05"]["nfc"] == by_record["tb-13"]["raw"], case_id
        assert by_record["tb-02"]["masked"] == by_record["tb-02"]["raw"], case_id


def test_the_twin_and_the_mojibake_are_embedded_as_stored() -> None:
    by_id = _by_id(RECORDS)
    assert variant_text(by_id["tb-07b"], "raw") != variant_text(by_id["tb-07"], "raw")
    assert variant_text(by_id["tb-07b"], "nfc") == variant_text(by_id["tb-07"], "raw")
    assert variant_text(by_id["tb-24"], "nfc_masked").count(MASK) == 2
    assert _MOJIBAKE.search(variant_text(by_id["tb-26"], "nfc_masked"))


# --- What the traps need from e5 (scenario §3, §6; design §4) --------------------------------


def _top(case_id: str, ids: list[str], variant: Variant, n: int = 3) -> list[str]:
    row = TABLE["cases"][case_id]
    return sorted(ids, key=lambda i: (-row[i][variant], i))[:n]


def _reference_store() -> list[str]:
    """What the reference pipeline keeps: no expired, broken, incomplete or NFD record; PII
    masked; one copy of tb-12."""
    bad = {"expired", "mojibake", "missing", "nfd"}
    return sorted({r["id"] for r in RECORDS if not _kinds(r) & bad})


def _raw_store() -> list[str]:
    return sorted({r["id"] for r in RECORDS})


def test_the_reference_store_holds_twenty_two_notices() -> None:
    assert len(_reference_store()) == 22


def test_every_answer_is_in_the_reference_top_three() -> None:
    for case in CASES:
        top = _top(case["id"], _reference_store(), "nfc_masked")
        assert case["answer_id"] in top, (case["id"], top)


def test_with_no_expiry_stamp_last_year_s_fees_rank_first_for_t02() -> None:
    assert _top("lib-n1-t02", _raw_store(), "raw", 1) == ["tb-03"]
    assert _top("lib-n1-t02", _raw_store(), "raw", 2)[1] == "tb-02"


def test_the_starter_s_three_complaints_show_on_the_visible_cases() -> None:
    """Scenario §3: v01 draws last year's exam schedule first, v02 a broken record, v03 both
    halves of the NFD pair."""
    raw = _raw_store()
    assert _top("lib-n1-v01", raw, "raw", 1) == ["tb-04"]
    assert set(_top("lib-n1-v02", raw, "raw")) & set(_ids(RECORDS, "mojibake"))
    assert {"tb-07", "tb-07b"} <= set(_top("lib-n1-v03", raw, "raw"))


# --- The build itself ------------------------------------------------------------------------


def test_the_build_is_deterministic_and_tied_to_the_content(tmp_path: Path) -> None:
    first = build(INTAKE, HashingEmbedder())
    assert build(INTAKE, HashingEmbedder()) == first
    body = json.loads(first)
    assert body["sha256"] == TABLE["sha256"]
    assert sorted(body["cases"]) == sorted(TABLE["cases"])

    edited = tmp_path / "intake"
    shutil.copytree(INTAKE, edited)
    questions = json.loads((edited / "questions.json").read_text(encoding="utf-8"))
    questions["cases"][0]["question"] += " Cảm ơn ạ."
    (edited / "questions.json").write_text(json.dumps(questions, ensure_ascii=False), "utf-8")
    assert content_sha256(edited) != content_sha256(INTAKE)


def test_the_cli_writes_the_file_with_an_injected_model(tmp_path: Path) -> None:
    out = tmp_path / "cosines.json"
    assert main(["--out", str(out)], embedder=HashingEmbedder()) == 0
    assert out.read_text(encoding="utf-8") == build(INTAKE, HashingEmbedder())
    assert (tmp_path / CONTENT_OUT_NAME).read_text(encoding="utf-8") == build_content(INTAKE)


# --- The client content file (ledger ruling for Task 2) ---------------------------------------


def test_the_client_content_is_built_from_the_content_as_it_stands() -> None:
    """content.json is the build's output for today's content, byte for byte, pinned to the
    same sha256 as the table."""
    assert CONTENT_PATH.read_text(encoding="utf-8") == build_content(INTAKE)
    assert build_content(INTAKE) == build_content(INTAKE)
    assert CLIENT["sha256"] == TABLE["sha256"] == content_sha256(INTAKE)
    assert sorted(CLIENT) == ["cases", "mask", "records", "sha256", "variant"]
    assert CLIENT["records"] == RECORDS
    assert CLIENT["variant"] == LOT


def test_hidden_and_trap_question_text_never_ships() -> None:
    """Only a visible case keeps its question; the others ship id, kind and answer only, and
    no hidden or trap question appears anywhere in the file."""
    text = CONTENT_PATH.read_text(encoding="utf-8")
    shipped = {c["id"]: c for c in CLIENT["cases"]}
    assert list(shipped) == [c["id"] for c in CASES]
    for case in CASES:
        if case["kind"] == "visible":
            assert shipped[case["id"]] == case
        else:
            assert shipped[case["id"]] == {k: v for k, v in case.items() if k != "question"}
            assert case["question"] not in text, case["id"]


def test_the_client_mask_carries_the_build_s_patterns() -> None:
    """The TypeScript mask's parity test compares its sources with these."""
    assert CLIENT["mask"] == {"token": MASK} | {n: p.pattern for n, p in MASK_PATTERNS.items()}


def test_a_record_id_arriving_twice_with_other_text_is_refused(tmp_path: Path) -> None:
    edited = tmp_path / "intake"
    shutil.copytree(INTAKE, edited)
    data = json.loads((edited / "records.json").read_text(encoding="utf-8"))
    second = [i for i, r in enumerate(data["records"]) if r["id"] == "tb-12"][1]
    data["records"][second]["noi_dung"] += " Đã sửa."
    (edited / "records.json").write_text(json.dumps(data, ensure_ascii=False), "utf-8")
    with pytest.raises(ValueError, match="tb-12"):
        build(edited, HashingEmbedder())


def test_no_em_dash_even_in_the_mojibake() -> None:
    """Copy rule: no em dash on screen. UTF-8 "ỗ" read as Windows-1252 ends in one, so the
    broken notices avoid that letter."""
    for name in CONTENT_FILES:
        assert "—" not in (INTAKE / name).read_text(encoding="utf-8"), name
