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
    assert modelconfig.region() == "us-east-1" and modelconfig.prompt_caching() is False


HUB_VARS = (
    "BEDROCK_GENERATION_MODEL_ID",
    "BEDROCK_CLAIM_CHECK_MODEL_ID",
    "BEDROCK_BACKUP_CHECK_MODEL_ID",
    "BEDROCK_REGION",
    "BEDROCK_USE_BACKUP_CHECK",
)


def test_hub_target_needs_the_env_ids_and_never_guesses(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("MODEL_SET", "hub_target")
    for var in HUB_VARS:
        monkeypatch.delenv(var, raising=False)
    with pytest.raises(ValueError, match="BEDROCK_GENERATION_MODEL_ID"):
        modelconfig.model_id("generation")
    with pytest.raises(ValueError, match="BEDROCK_CLAIM_CHECK_MODEL_ID"):
        modelconfig.model_id("claim_check")
    assert modelconfig.region() == "us-east-1"  # the Hub's region is the default
    monkeypatch.setenv("BEDROCK_GENERATION_MODEL_ID", "profile-sonnet")
    monkeypatch.setenv("BEDROCK_CLAIM_CHECK_MODEL_ID", "profile-haiku")
    monkeypatch.setenv("BEDROCK_REGION", "us-west-2")
    assert modelconfig.model_id("generation") == "profile-sonnet"
    assert modelconfig.model_id("claim_check") == "profile-haiku"
    assert modelconfig.model_id("decodability") == "profile-haiku"
    assert modelconfig.region() == "us-west-2"


def test_backup_check_is_used_only_when_switched_on_and_every_use_is_logged(
    monkeypatch: pytest.MonkeyPatch, caplog: pytest.LogCaptureFixture
) -> None:
    monkeypatch.setenv("MODEL_SET", "hub_target")
    monkeypatch.setenv("BEDROCK_CLAIM_CHECK_MODEL_ID", "profile-haiku-55")
    monkeypatch.delenv("BEDROCK_BACKUP_CHECK_MODEL_ID", raising=False)
    monkeypatch.delenv("BEDROCK_USE_BACKUP_CHECK", raising=False)
    with caplog.at_level("WARNING"):
        assert modelconfig.model_id("claim_check") == "profile-haiku-55"  # off by default
    assert "BACKUP" not in caplog.text
    monkeypatch.setenv("BEDROCK_USE_BACKUP_CHECK", "true")
    with pytest.raises(ValueError, match="BEDROCK_BACKUP_CHECK_MODEL_ID"):  # no silent fallback
        modelconfig.model_id("claim_check")
    monkeypatch.setenv("BEDROCK_BACKUP_CHECK_MODEL_ID", "profile-haiku-45")
    caplog.clear()
    with caplog.at_level("WARNING"):
        assert modelconfig.model_id("claim_check") == "profile-haiku-45"
        assert modelconfig.model_id("claim_check") == "profile-haiku-45"
    assert caplog.text.count("BACKUP") == 2  # every switch is logged
    monkeypatch.setenv("BEDROCK_GENERATION_MODEL_ID", "profile-sonnet")
    assert modelconfig.model_id("generation") == "profile-sonnet"  # generation never switches


def test_backup_switch_is_ignored_outside_the_hub_set(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.delenv("MODEL_SET", raising=False)
    monkeypatch.setenv("BEDROCK_USE_BACKUP_CHECK", "true")
    assert modelconfig.use_backup_check() is False
    assert modelconfig.model_id("claim_check") == "us.anthropic.claude-sonnet-4-5-20250929-v1:0"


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
