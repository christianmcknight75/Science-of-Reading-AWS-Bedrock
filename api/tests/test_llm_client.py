import logging
from typing import Any

import pytest

from app.llm import BedrockLLM, DailyCallCap, DailyCapReached, LLMAccessDenied, LLMError
from app.prompt import ANSWER_TOOL


class FakeBedrock:
    def __init__(
        self, response: dict[str, Any] | None = None, error: Exception | None = None
    ) -> None:
        self.response = response or {}
        self.error = error
        self.request: dict[str, Any] = {}

    def converse(self, **kwargs: Any) -> dict[str, Any]:
        self.request = kwargs
        if self.error:
            raise self.error
        return self.response


def call(client: FakeBedrock, **kw: Any) -> Any:
    llm = BedrockLLM(client, region="us-east-2", **kw)
    return llm.converse(model_id="m", system="s", user="u", max_tokens=50, tool=ANSWER_TOOL)


def test_request_forces_the_tool_caps_tokens_and_uses_temperature_zero() -> None:
    fake = FakeBedrock(
        {
            "output": {
                "message": {
                    "content": [
                        {
                            "toolUse": {
                                "name": "submit_answer",
                                "input": {"answerable": False, "claims": []},
                            }
                        }
                    ]
                }
            },
            "usage": {"inputTokens": 10, "outputTokens": 3},
        }
    )
    out = call(fake)
    assert fake.request["modelId"] == "m"
    assert fake.request["inferenceConfig"] == {"maxTokens": 50, "temperature": 0}
    assert fake.request["toolConfig"]["toolChoice"] == {"tool": {"name": "submit_answer"}}
    assert "guardrailConfig" not in fake.request
    assert out.tool_input == {"answerable": False, "claims": []} and out.input_tokens == 10


def test_guardrail_is_attached_when_configured() -> None:
    fake = FakeBedrock({"output": {"message": {"content": []}}})
    call(fake, guardrail_id="gr-1", guardrail_version="3")
    assert fake.request["guardrailConfig"] == {
        "guardrailIdentifier": "gr-1",
        "guardrailVersion": "3",
    }


def test_guardrail_intervention_and_sdk_errors_become_llm_error() -> None:
    with pytest.raises(LLMError):
        call(FakeBedrock({"stopReason": "guardrail_intervened"}))
    with pytest.raises(LLMError):
        call(FakeBedrock(error=RuntimeError("AccessDenied")))


# ---- robustness: retries, AccessDenied, usage logging, daily cap ----------------------------
class ClientErr(Exception):
    def __init__(self, code: str, message: str = "") -> None:
        super().__init__(code)
        self.response = {"Error": {"Code": code, "Message": message}}


class Flaky:
    """Fails with the given errors in order, then succeeds."""

    def __init__(self, errors: list[Exception]) -> None:
        self.errors = list(errors)
        self.calls = 0

    def converse(self, **_: Any) -> dict[str, Any]:
        self.calls += 1
        if self.errors:
            raise self.errors.pop(0)
        return {
            "output": {"message": {"content": []}},
            "usage": {"inputTokens": 7, "outputTokens": 2},
        }


def make(
    client: Any, sleeps: list[float] | None = None, cap: DailyCallCap | None = None, **kw: Any
) -> Any:
    llm = BedrockLLM(
        client,
        region="us-east-1",
        cap=cap or DailyCallCap(),
        sleep=(sleeps.append if sleeps is not None else lambda _s: None),
        **kw,
    )
    return llm.converse(model_id="m", system="s", user="u", max_tokens=50, tool=ANSWER_TOOL)


def test_throttling_and_unavailable_are_retried_with_backoff() -> None:
    sleeps: list[float] = []
    client = Flaky([ClientErr("ThrottlingException"), ClientErr("ServiceUnavailableException")])
    out = make(client, sleeps)
    assert client.calls == 3 and len(sleeps) == 2 and out.input_tokens == 7
    assert all(0 <= s <= 8 for s in sleeps)


def test_retries_stop_after_the_limit() -> None:
    client = Flaky([ClientErr("ThrottlingException")] * 10)
    with pytest.raises(LLMError, match="ThrottlingException"):
        make(client)
    assert client.calls == 4


def test_other_errors_are_not_retried() -> None:
    client = Flaky([ClientErr("ValidationException", "bad"), ClientErr("ThrottlingException")])
    with pytest.raises(LLMError, match="ValidationException"):
        make(client)
    assert client.calls == 1


@pytest.mark.parametrize(
    ("message", "expected"),
    [
        ("explicit deny in a service control policy", "SCP"),
        ("no permissions boundary allows it", "permissions boundary"),
        (
            "You don't have access to the model with the specified model ID",
            "no access to the model",
        ),
        (
            "not authorized: no identity-based policy allows bedrock:InvokeModel",
            "missing permission",
        ),
    ],
)
def test_access_denied_is_clear_and_never_retried(message: str, expected: str) -> None:
    client = Flaky([ClientErr("AccessDeniedException", message)] * 3)
    with pytest.raises(LLMAccessDenied, match=expected):
        make(client)
    assert client.calls == 1


def test_token_usage_is_logged_as_counts_only(caplog: pytest.LogCaptureFixture) -> None:
    llm = BedrockLLM(Flaky([]), region="us-east-1", cap=DailyCallCap())
    with caplog.at_level(logging.INFO, logger="app.llm"):
        llm.converse(
            model_id="m",
            system="SECRET-SYSTEM",
            user="SECRET-QUESTION about Maria",
            max_tokens=50,
            tool=ANSWER_TOOL,
        )
    assert "input_tokens=7" in caplog.text and "output_tokens=2" in caplog.text
    assert "SECRET" not in caplog.text and "Maria" not in caplog.text


def test_daily_cap_stops_calls_and_resets_the_next_day() -> None:
    day = ["2026-12-01"]
    cap = DailyCallCap(lambda: day[0])
    client = Flaky([])
    make(client, cap=cap, daily_cap=2)
    make(client, cap=cap, daily_cap=2)
    with pytest.raises(DailyCapReached):
        make(client, cap=cap, daily_cap=2)
    assert client.calls == 2 and cap.reached(2)
    day[0] = "2026-12-02"
    assert not cap.reached(2)
    make(client, cap=cap, daily_cap=2)
    assert client.calls == 3


def test_every_retry_counts_toward_the_cap() -> None:
    cap = DailyCallCap()
    make(Flaky([ClientErr("ThrottlingException")]), cap=cap)
    assert cap.count == 2


def test_check_tool_schema_is_strict_for_small_models() -> None:
    from app.prompt import CHECK_SYSTEM, CHECK_TOOL

    schema = CHECK_TOOL.schema
    item = schema["properties"]["checks"]["items"]
    assert schema["additionalProperties"] is False and item["additionalProperties"] is False
    assert item["required"] == ["index", "verdict"]
    assert item["properties"]["verdict"]["enum"] == ["supported", "unsupported", "contradicted"]
    assert "exactly one entry per claim" in CHECK_SYSTEM


def test_guard_turns_q_and_a_off_with_a_friendly_message_when_the_cap_is_reached(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    from fastapi import HTTPException

    from app import qa
    from app.config import Settings

    cap = DailyCallCap()
    monkeypatch.setattr(qa, "CALL_CAP", cap)
    s = Settings(qa_enabled=True, llm_mode="bedrock", daily_model_call_cap=1)
    qa.guard("user-a", s)  # under the cap
    cap.take(1)
    with pytest.raises(HTTPException) as err:
        qa.guard("user-a", s)
    assert err.value.status_code == 503 and "try again tomorrow" in err.value.detail
