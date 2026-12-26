from typing import Any

import pytest
from fastapi.testclient import TestClient
from pydantic import SecretStr, ValidationError

from vgame.config import Settings
from vgame.main import create_app


def test_defaults(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.delenv("ENV", raising=False)
    monkeypatch.delenv("CORS_ORIGINS", raising=False)

    settings = Settings(_env_file=None)

    assert settings.env == "development"
    assert settings.cors_origins == ["http://localhost:5173"]
    assert settings.docs_enabled


def test_reads_env_and_comma_separated_origins(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("ENV", "production")
    monkeypatch.setenv("CORS_ORIGINS", "https://game.example, https://staging.example ,")

    settings = Settings(_env_file=None)

    assert settings.env == "production"
    assert settings.cors_origins == ["https://game.example", "https://staging.example"]
    assert not settings.docs_enabled


@pytest.mark.parametrize(
    ("name", "value"),
    [("ENV", "staging"), ("CORS_ORIGINS", "*"), ("CORS_ORIGINS", "https://a.example,*")],
)
def test_rejects_invalid_values(monkeypatch: pytest.MonkeyPatch, name: str, value: str) -> None:
    monkeypatch.setenv(name, value)

    with pytest.raises(ValidationError):
        Settings(_env_file=None)


def test_rejects_a_quota_the_cap_cannot_serve() -> None:
    # daily-shift §3.1 hands the class 90 % of the cap, out of which every learner gets P and
    # the shared reserve R is set aside. One learner plus R must therefore fit in that share;
    # otherwise /api/quota promises calls the provider ceiling will refuse (e.g. the 13/17
    # defaults, which are sized for a cap of 500, left on a much smaller cap).
    with pytest.raises(ValidationError, match="DAILY_LLM_CALL_CAP"):
        Settings(_env_file=None, daily_llm_call_cap=20)


@pytest.mark.parametrize("cap", [1, 20, 33])
def test_rejects_the_big_cap_defaults_left_on_a_smaller_cap(cap: int) -> None:
    """One learner plus R must fit in the class share. This is as far as a settings-level check
    reaches: the rest of §3.1 counts a projector and a class, which a solo instance has neither
    of, so caps above 33 with these defaults are left to tests/test_deploy_config.py, which
    checks them against the blueprint that really does deploy to a classroom."""
    with pytest.raises(ValidationError, match="DAILY_LLM_CALL_CAP"):
        Settings(_env_file=None, daily_llm_call_cap=cap)


@pytest.mark.parametrize(("cap", "learner", "reserve"), [(10, 1, 1), (20, 2, 10), (60, 4, 7)])
def test_accepts_a_small_cap_sized_for_one_machine(cap: int, learner: int, reserve: int) -> None:
    """A dev or solo instance runs a small cap with a small P and R and no class at all; the
    check must not demand room for a projector pool nobody is using."""
    assert (
        Settings(
            _env_file=None,
            daily_llm_call_cap=cap,
            quota_learner_calls=learner,
            quota_reserve_calls=reserve,
        ).daily_llm_call_cap
        == cap
    )


def test_a_zero_cap_still_serves_the_endpoints_that_cost_nothing(settings: Settings) -> None:
    """The point of not raising: uvicorn --factory calls create_app at boot, so a validation
    error there means the Render health check fails and the whole site goes, including the
    endpoints that never touch the key."""
    # Built through the constructor, not model_copy: the validator has to let it through.
    values: dict[str, Any] = settings.model_dump() | {"daily_llm_call_cap": 0}
    zero = Settings(**values, _env_file=None)
    with TestClient(create_app(zero)) as client:
        assert client.get("/api/health").status_code == 200
        quota = client.get("/api/quota")
        assert quota.status_code == 200
        assert quota.json()["remaining"] == 0  # no calls today, which is what cap 0 asks for


def test_a_zero_cap_stops_the_calls_not_the_server() -> None:
    """Turning spending off for a day is a legal field value (ge=0) and DailyCap(0) already
    refuses every call. Raising here instead would take create_app down with it, so uvicorn
    --factory never serves and the site loses /api/levels, /api/blocks and the preview too --
    the endpoints that cost nothing and were all that was left to play with."""
    settings = Settings(_env_file=None, daily_llm_call_cap=0)
    assert settings.daily_llm_call_cap == 0


def test_accepts_the_deployed_and_default_quota_shapes() -> None:
    assert Settings(_env_file=None).quota_learner_calls == 13  # cap 500: 13 + 17 <= 450
    render = Settings(
        _env_file=None, daily_llm_call_cap=200, quota_learner_calls=4, quota_reserve_calls=17
    )
    assert render.quota_learner_calls == 4  # cap 200: 4 + 17 <= 180


@pytest.mark.parametrize("value", ["", "   "])
def test_a_blank_class_code_is_no_class_code(monkeypatch: pytest.MonkeyPatch, value: str) -> None:
    # What a dashboard leaves behind when the owner clears the field to open the game to everyone.
    monkeypatch.setenv("CLASS_CODE", value)
    assert Settings(_env_file=None).class_code is None


def test_the_class_code_is_kept_as_it_is_compared(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.delenv("CLASS_CODE", raising=False)
    assert Settings(_env_file=None).class_code is None
    monkeypatch.setenv("CLASS_CODE", " K7PM-4XQT ")
    code = Settings(_env_file=None).class_code
    assert code is not None
    assert code.get_secret_value() == "k7pm4xqt"


@pytest.mark.parametrize(
    "value",
    ["k7pm-4xq", "lớp-ai-2026", "k7pm_4xqt!", "x" * 33, "--------"],
    ids=["seven-characters", "accents", "symbols", "too-long", "hyphens-only"],
)
def test_a_class_code_nobody_could_use_stops_the_start(
    monkeypatch: pytest.MonkeyPatch, value: str
) -> None:
    """Loud, not off: a code refused quietly would leave the class's calls open to everyone. And
    the reason goes to the host's log, so the code itself must not."""
    monkeypatch.setenv("CLASS_CODE", value)
    with pytest.raises(ValidationError, match="CLASS_CODE") as failure:
        Settings(_env_file=None)
    assert value not in str(failure.value)


def test_a_bad_setting_never_quotes_what_it_was_given() -> None:
    """Pydantic quotes the input it refused, and for a check of the whole model that is every
    setting: the first characters of the Gemini key went into the host's log."""
    with pytest.raises(ValidationError, match="DAILY_LLM_CALL_CAP") as failure:
        Settings(_env_file=None, gemini_api_key=SecretStr("made-up"), daily_llm_call_cap=20)
    assert "input_value" not in str(failure.value)
