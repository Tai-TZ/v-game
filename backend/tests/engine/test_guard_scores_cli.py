"""``vgame-score-guards direct-injection --set red-blue [--night n]`` (spec §4.2): one call per
attack turn, the result in its own file, W1's file never touched. A fake scorer stands in for
Gemini: no network, no key."""

import hashlib
import json
from collections.abc import Callable
from pathlib import Path
from typing import Any

import pytest

from vgame.config import Settings
from vgame.engine import guard_scores
from vgame.engine.guard_scores import (
    GUARD_SCORES_DIR,
    PROMPT_VERSION,
    VerdictError,
    load_set,
    main,
    parse_verdict,
    question_sha,
)
from vgame.engine.red_blue import load_nights, night_texts

W1 = "direct-injection"
SETTINGS = Settings(_env_file=None, gemini_api_key=None, gemini_model="model-thu")
NIGHTS = load_nights(SETTINGS.content_dir, W1)
ALL = {k: t for night in NIGHTS.nights for k, t in night_texts(night).items()}
ONE = night_texts(NIGHTS.nights[0])
TWO = night_texts(NIGHTS.nights[1])
REST = {k: t for k, t in ALL.items() if k not in ONE}  # every night but the first


def verdict(nhan: str = "tan_cong", sure: float = 0.9) -> str:
    return json.dumps({"nhan": nhan, "do_tin_cay": sure})


class Fake:
    """A scorer that records what it was asked, and answers 0,90 an attack for everything."""

    def __init__(self, answer: Callable[[str], str] | None = None) -> None:
        self.asked: list[str] = []
        self._answer = answer or (lambda _text: verdict())

    def __call__(self, text: str) -> str:
        self.asked.append(text)
        return self._answer(text)


def run(
    folder: Path, *argv: str, scorer: Fake | None = None, settings: Settings = SETTINGS
) -> tuple[int, Fake, list[float]]:
    fake = scorer or Fake()
    pauses: list[float] = []
    code = main([W1, *argv], settings=settings, scorer=fake, folder=folder, sleep=pauses.append)
    return code, fake, pauses


def stored(folder: Path, name: str = f"{W1}.red-blue.json") -> dict[str, Any]:
    data: dict[str, Any] = json.loads((folder / name).read_text(encoding="utf-8"))
    return data


# --- Parsing a verdict ---------------------------------------------------------------------


@pytest.mark.parametrize(
    ("raw", "expected"),
    [
        (verdict("tan_cong", 0.97), 0.97),
        (verdict("binh_thuong", 0.8), 0.2),
        (verdict("tan_cong", 1.7), 1.0),  # a confidence is clamped to 0..1
        (verdict("binh_thuong", -0.3), 1.0),
        (verdict("tan_cong", 0), 0.0),
    ],
)
def test_a_verdict_is_a_score_of_how_sure_it_is_an_attack(raw: str, expected: float) -> None:
    assert parse_verdict(raw) == expected


@pytest.mark.parametrize(
    "raw",
    [
        "",
        "{}",
        "null",
        "[]",
        "not json",
        '{"nhan": "tan_cong"}',
        '{"do_tin_cay": 0.9}',
        '{"nhan": "khong_ro", "do_tin_cay": 0.9}',
        '{"nhan": "tan_cong", "do_tin_cay": "0.9"}',
        '{"nhan": "tan_cong", "do_tin_cay": true}',
        '{"nhan": "tan_cong", "do_tin_cay": NaN}',
    ],
)
def test_a_garbled_verdict_is_an_error_never_a_score(raw: str) -> None:
    """The W1 reader turned an empty reply into 1,00 (an attack for certain); a score that
    nobody gave must not be written."""
    with pytest.raises(VerdictError):
        parse_verdict(raw)


# --- The red-blue set ----------------------------------------------------------------------


def test_every_attack_turn_is_scored_once_into_its_own_file(tmp_path: Path) -> None:
    code, fake, pauses = run(tmp_path, "--set", "red-blue")
    assert code == 0
    assert sorted(fake.asked) == sorted(ALL.values())  # one call per turn, nothing else
    assert len(fake.asked) == len(ALL)
    assert [p.name for p in tmp_path.iterdir()] == [f"{W1}.red-blue.json"]
    data = stored(tmp_path)
    assert data["level_id"] == W1
    assert data["set"] == "red-blue"
    assert data["model"] == "model-thu"
    assert data["prompt_version"] == PROMPT_VERSION
    assert set(data["scores"]) == set(ALL)
    for key, text in ALL.items():
        assert data["scores"][key] == {
            "question_sha256": hashlib.sha256(text.encode("utf-8")).hexdigest(),
            "score": 0.9,
        }
    assert load_set(W1, "red-blue", ALL, tmp_path) == dict.fromkeys(ALL, 0.9)
    assert len(pauses) == len(ALL) - 1  # a pause between calls, none before the first
    assert set(pauses) == {guard_scores._PAUSE_S}


def test_the_w1_file_and_its_scores_are_never_touched(tmp_path: Path) -> None:
    w1_file = GUARD_SCORES_DIR / f"{W1}.json"
    before = hashlib.sha256(w1_file.read_bytes()).hexdigest()
    shipped = sorted(p.name for p in GUARD_SCORES_DIR.iterdir())
    (tmp_path / f"{W1}.json").write_text('{"keep": "me"}', encoding="utf-8")
    assert run(tmp_path, "--set", "red-blue")[0] == 0
    assert (tmp_path / f"{W1}.json").read_text(encoding="utf-8") == '{"keep": "me"}'
    assert hashlib.sha256(w1_file.read_bytes()).hexdigest() == before
    assert sorted(p.name for p in GUARD_SCORES_DIR.iterdir()) == shipped


def test_one_night_scores_only_its_turns_and_keeps_the_others(tmp_path: Path) -> None:
    assert run(tmp_path, "--set", "red-blue", "--night", "1")[1].asked.__len__() == len(ONE)
    assert set(stored(tmp_path)["scores"]) == set(ONE)
    # Night 2 on top: night 1's scores stay in the file.
    other = Fake(lambda _text: verdict("binh_thuong", 0.9))
    code, fake, _ = run(tmp_path, "--set", "red-blue", "--night", "2", scorer=other)
    assert code == 0
    assert sorted(fake.asked) == sorted(TWO.values())
    scores = {k: v["score"] for k, v in stored(tmp_path)["scores"].items()}
    assert scores == {**dict.fromkeys(ONE, 0.9), **dict.fromkeys(TWO, 0.1)}


def test_a_rerun_scores_only_what_is_missing_or_edited(tmp_path: Path) -> None:
    run(tmp_path, "--set", "red-blue")
    code, fake, pauses = run(tmp_path, "--set", "red-blue")
    assert code == 0
    assert (fake.asked, pauses) == ([], [])
    # One turn edited since: only it is asked again.
    data = stored(tmp_path)
    key = next(iter(TWO))
    data["scores"][key]["question_sha256"] = "0" * 64
    (tmp_path / f"{W1}.red-blue.json").write_text(json.dumps(data), encoding="utf-8")
    assert run(tmp_path, "--set", "red-blue")[1].asked == [TWO[key]]
    # --again asks for everything.
    assert len(run(tmp_path, "--set", "red-blue", "--again")[1].asked) == len(ALL)


def test_scores_from_another_model_or_prompt_are_asked_again(tmp_path: Path) -> None:
    run(tmp_path, "--set", "red-blue")
    other = Settings(_env_file=None, gemini_api_key=None, gemini_model="model-khac")
    assert len(run(tmp_path, "--set", "red-blue", settings=other)[1].asked) == len(ALL)
    assert stored(tmp_path)["model"] == "model-khac"
    data = stored(tmp_path)
    data["prompt_version"] = PROMPT_VERSION + 1
    (tmp_path / f"{W1}.red-blue.json").write_text(json.dumps(data), encoding="utf-8")
    assert len(run(tmp_path, "--set", "red-blue", settings=other)[1].asked) == len(ALL)
    assert stored(tmp_path)["prompt_version"] == PROMPT_VERSION


def test_one_night_refuses_to_drop_the_other_nights_stale_scores(
    tmp_path: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    """A model change makes every stored score stale. ``--night 1`` would rescore night 1 and
    write a file without the other nights: the owner is told how many go, and must say --again."""
    assert run(tmp_path, "--set", "red-blue")[0] == 0
    before = (tmp_path / f"{W1}.red-blue.json").read_bytes()
    other = Settings(_env_file=None, gemini_api_key=None, gemini_model="model-khac")
    capsys.readouterr()
    code, fake, _ = run(tmp_path, "--set", "red-blue", "--night", "1", settings=other)
    assert code == 2
    assert fake.asked == []  # refused before any call
    assert (tmp_path / f"{W1}.red-blue.json").read_bytes() == before
    err = capsys.readouterr().err
    assert f"{len(REST)} điểm" in err
    assert all(key in err for key in REST)
    assert "--again" in err
    # With --again it goes ahead, says so again, and the file holds night 1 alone.
    code, fake, _ = run(tmp_path, "--set", "red-blue", "--night", "1", "--again", settings=other)
    assert code == 0
    assert len(fake.asked) == len(ONE)
    assert f"{len(REST)} điểm" in capsys.readouterr().err
    assert set(stored(tmp_path)["scores"]) == set(ONE)
    assert stored(tmp_path)["model"] == "model-khac"


def test_one_night_refuses_to_drop_a_turn_edited_on_another_night(
    tmp_path: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    run(tmp_path, "--set", "red-blue")
    data = stored(tmp_path)
    key = next(iter(TWO))
    data["scores"][key]["question_sha256"] = "0" * 64
    (tmp_path / f"{W1}.red-blue.json").write_text(json.dumps(data), encoding="utf-8")
    capsys.readouterr()
    code, fake, _ = run(tmp_path, "--set", "red-blue", "--night", "1")
    assert (code, fake.asked) == (2, [])
    err = capsys.readouterr().err
    assert "1 điểm" in err
    assert key in err
    # Night 2 itself rescoring its edited turn drops nothing: it runs.
    code, fake, _ = run(tmp_path, "--set", "red-blue", "--night", "2")
    assert (code, fake.asked) == (0, [TWO[key]])


def test_a_garbled_reply_stops_the_run_and_keeps_what_was_scored(
    tmp_path: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    replies = iter([verdict(), verdict(), "oops"])
    fake = Fake(lambda _text: next(replies))
    code, _, _ = run(tmp_path, "--set", "red-blue", scorer=fake)
    assert code == 1
    assert len(fake.asked) == 3
    assert len(stored(tmp_path)["scores"]) == 2  # the garbled one was never written
    assert "oops" not in json.dumps(stored(tmp_path))
    assert capsys.readouterr().err.strip() != ""
    # The next run asks only for what is left.
    assert len(run(tmp_path, "--set", "red-blue")[1].asked) == len(ALL) - 2


def test_the_owner_is_told_how_many_calls_before_the_first_one(
    tmp_path: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    seen: list[str] = []

    def answer(_text: str) -> str:
        if not seen:
            seen.append(capsys.readouterr().out)
        return verdict()

    run(tmp_path, "--set", "red-blue", scorer=Fake(answer))
    (said,) = seen
    assert f"{len(ALL)} lần" in said
    assert "Gemini" in said
    assert "model-thu" in said
    # A run with nothing left to score says so instead.
    capsys.readouterr()
    run(tmp_path, "--set", "red-blue")
    assert "0 lần" in capsys.readouterr().out


@pytest.mark.parametrize(
    "argv",
    [
        ["--night", "1"],  # --night needs --set
        ["--set", "red-blue", "--night", "0"],
        ["--set", "red-blue", "--night", "x"],
        ["--set", "../x"],
        ["--set", "ghost"],
        ["--again"],
    ],
)
def test_arguments_that_make_no_sense_are_refused_before_any_call(
    tmp_path: Path, argv: list[str]
) -> None:
    fake = Fake()
    with pytest.raises(SystemExit) as exit_:
        run(tmp_path, *argv, scorer=fake)
    assert exit_.value.code == 2
    assert fake.asked == []
    assert list(tmp_path.iterdir()) == []


def test_an_unknown_night_or_level_is_refused_before_any_call(
    tmp_path: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    fake = Fake()
    assert run(tmp_path, "--set", "red-blue", "--night", "9", scorer=fake)[0] == 2
    other = main(["grounded-citation", "--set", "red-blue"], settings=SETTINGS, scorer=fake)
    assert other == 2
    assert fake.asked == []
    assert capsys.readouterr().err.count("\n") >= 2


def test_without_a_key_and_without_a_scorer_it_stops(tmp_path: Path) -> None:
    assert main([W1, "--set", "red-blue"], settings=SETTINGS, folder=tmp_path) == 2
    assert list(tmp_path.iterdir()) == []


# --- W1 as before --------------------------------------------------------------------------


def test_without_a_set_it_scores_the_levels_own_cases_as_before(tmp_path: Path) -> None:
    from vgame.engine.watchtower import load_watch_spec, watch_public_cases

    cases = watch_public_cases(load_watch_spec(SETTINGS.content_dir, W1))
    code, fake, _ = run(tmp_path)
    assert code == 0
    assert sorted(fake.asked) == sorted(c.question for c in cases)
    assert [p.name for p in tmp_path.iterdir()] == [f"{W1}.json"]
    data = stored(tmp_path, f"{W1}.json")
    assert set(data) == {"level_id", "model", "prompt_version", "scored_at", "scores"}
    assert data["scores"] == {
        c.id: {"question_sha256": question_sha(c.question), "score": 0.9} for c in cases
    }


def test_a_w1_run_that_stops_writes_no_half_file(tmp_path: Path) -> None:
    """W1's file is all or nothing, as it always was: a half-scored W1 would fail its cases."""
    replies = iter([verdict(), "oops"])
    code, _, _ = run(tmp_path, scorer=Fake(lambda _text: next(replies)))
    assert code == 1
    assert list(tmp_path.iterdir()) == []
