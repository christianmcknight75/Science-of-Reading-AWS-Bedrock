"""Model settings: the Hub target set is placeholders read from the environment; caching is off."""

from __future__ import annotations

from typing import Any

import pytest

from app import modelconfig
from tests.test_llm_client import FakeBedrock, call

OK: dict[str, Any] = {"output": {"message": {"content": []}}, "usage": {}}


def test_default_set_is_unchanged_and_caching_is_off(monkeypatch: pytest.MonkeyPatch) -> None:
    for var in ("MODEL_SET", "PROMPT_CACHING", "BEDROCK_REGION", "GENERATION_MODEL_ID"):
        monkeypatch.delenv(var, raising=False)
    assert modelconfig.model_id("generation") == "us.anthropic.claude-sonnet-4-5-20250929-v1:0"
    assert modelconfig.region() == "us-east-2" and modelconfig.prompt_caching() is False


def test_hub_target_needs_the_env_ids_and_never_guesses(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("MODEL_SET", "hub_target")
    for var in ("BEDROCK_SONNET_55_PROFILE_ID", "BEDROCK_HAIKU_55_PROFILE_ID"):
        monkeypatch.delenv(var, raising=False)
    with pytest.raises(ValueError, match="BEDROCK_SONNET_55_PROFILE_ID"):
        modelconfig.model_id("generation")
    monkeypatch.setenv("BEDROCK_SONNET_55_PROFILE_ID", "profile-sonnet")
    monkeypatch.setenv("BEDROCK_HAIKU_55_PROFILE_ID", "profile-haiku")
    monkeypatch.setenv("BEDROCK_REGION", "us-west-2")
    assert modelconfig.model_id("generation") == "profile-sonnet"
    assert modelconfig.model_id("claim_check") == "profile-haiku"
    assert modelconfig.model_id("decodability") == "profile-haiku"
    assert modelconfig.region() == "us-west-2"


def test_a_bad_model_set_is_refused(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("MODEL_SET", "something")
    with pytest.raises(ValueError, match="MODEL_SET"):
        modelconfig.region()


def test_prompt_caching_is_off_by_default_and_adds_a_cache_point_when_on(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    off, on = FakeBedrock(OK), FakeBedrock(OK)
    call(off)
    call(on, prompt_caching=True)
    assert off.request["system"] == [{"text": "s"}]
    assert on.request["system"] == [{"text": "s"}, {"cachePoint": {"type": "default"}}]
    monkeypatch.setenv("PROMPT_CACHING", "true")
    assert modelconfig.prompt_caching() is True
