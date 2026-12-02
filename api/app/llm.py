"""Claude on Bedrock through the Converse API. Model IDs are passed in by the caller (config)."""

from __future__ import annotations

import logging
import random
import threading
import time
from collections.abc import Callable
from dataclasses import dataclass
from datetime import UTC, datetime
from typing import Any, Protocol

log = logging.getLogger(__name__)

RETRY_CODES = frozenset(
    {"ThrottlingException", "TooManyRequestsException", "ServiceUnavailableException"}
)
MAX_ATTEMPTS = 4  # one try plus three retries
BASE_DELAY_S = 0.5
MAX_DELAY_S = 8.0
REQUEST_TIMEOUT_S = 30  # per request; a slow model must not hold a teacher's screen forever
CONNECT_TIMEOUT_S = 5
DEFAULT_DAILY_CAP = 500


class LLMError(Exception):
    """The model call failed or was blocked. The engine turns this into an honest fallback."""


class LLMAccessDenied(LLMError):
    """Bedrock said AccessDenied. The message says what to check; it never includes credentials."""


class LLMCredentialError(LLMError):
    """AWS credentials are missing, expired, or invalid. Engine returns "unavailable" for this."""


class DailyCapReached(LLMError):
    """DAILY_MODEL_CALL_CAP model calls were made today (UTC). Q&A is off until tomorrow."""


class DailyCallCap:
    """Counts model requests per UTC day, in this process. Counts only, no content.

    One App Runner instance serves the pilot, so a per-process counter is the cap. If the service is
    ever scaled out, the real ceiling is cap x instances
    (noted in docs/architecture/BEDROCK_SWITCH.md)."""

    def __init__(self, today: Callable[[], str] | None = None) -> None:
        self._today = today or (lambda: datetime.now(UTC).date().isoformat())
        self._lock = threading.Lock()
        self._day = ""
        self._count = 0

    def _roll(self) -> None:
        day = self._today()
        if day != self._day:
            self._day, self._count = day, 0

    def reached(self, cap: int) -> bool:
        with self._lock:
            self._roll()
            return self._count >= cap

    def take(self, cap: int) -> None:
        """Count one request, or raise DailyCapReached without counting it."""
        with self._lock:
            self._roll()
            if self._count >= cap:
                raise DailyCapReached("daily model call cap reached")
            self._count += 1

    @property
    def count(self) -> int:
        with self._lock:
            self._roll()
            return self._count


CALL_CAP = DailyCallCap()


def access_denied_hint(message: str) -> str:
    """What an AccessDeniedException most likely means, in plain words (no secrets are echoed)."""
    m = message.lower()
    if "service control policy" in m or "explicit deny in a service control" in m:
        return "an organization policy (SCP) blocks this call; ask the Hub to lift it (#15)"
    if "permissions boundary" in m:
        return "the permissions boundary on the role does not allow this model or region"
    if (
        "marketplace" in m
        or "not subscribed" in m
        or "model access" in m
        or "don't have access to the model" in m
    ):
        return "this account has no access to the model; subscribe to it on the Hub storefront"
    if "region" in m:
        return "the model may not be enabled in this region; check BEDROCK_REGION"
    if "no identity-based policy" in m:
        return "the role has no policy that allows bedrock:InvokeModel (missing permission)"
    return "access was denied (SCP, boundary, model access or region); see BEDROCK_SWITCH.md"


@dataclass(frozen=True)
class ToolSpec:
    name: str
    description: str
    schema: dict[str, Any]


@dataclass(frozen=True)
class LLMResult:
    tool_input: dict[str, Any] | None
    text: str
    input_tokens: int
    output_tokens: int


class LLM(Protocol):
    def converse(
        self, *, model_id: str, system: str, user: str, max_tokens: int, tool: ToolSpec
    ) -> LLMResult: ...


class BedrockLLM:
    def __init__(
        self,
        client: Any = None,
        *,
        region: str,
        profile: str = "",
        guardrail_id: str = "",
        guardrail_version: str = "DRAFT",
        prompt_caching: bool = False,
        daily_cap: int = DEFAULT_DAILY_CAP,
        cap: DailyCallCap | None = None,
        cap_fn: Callable[[int], None] | None = None,
        sleep: Callable[[float], None] = time.sleep,
    ) -> None:
        if client is None:
            import boto3
            from botocore.config import Config

            session = boto3.Session(profile_name=profile or None, region_name=region)
            client = session.client(
                "bedrock-runtime",
                config=Config(
                    connect_timeout=CONNECT_TIMEOUT_S,
                    read_timeout=REQUEST_TIMEOUT_S,
                    retries={"max_attempts": 1, "mode": "standard"},  # we retry ourselves, once
                ),
            )
        self._client = client
        self._daily_cap = daily_cap
        # cap_fn takes priority (DB-backed); cap is the in-process fallback
        self._cap_fn: Callable[[int], None] = cap_fn or (lambda n: (cap or CALL_CAP).take(n))
        self._sleep = sleep
        self._cache = prompt_caching
        self._guardrail = (
            {"guardrailIdentifier": guardrail_id, "guardrailVersion": guardrail_version}
            if guardrail_id
            else None
        )

    def converse(
        self, *, model_id: str, system: str, user: str, max_tokens: int, tool: ToolSpec
    ) -> LLMResult:
        request: dict[str, Any] = {
            "modelId": model_id,
            "system": [
                {"text": system},
                *([{"cachePoint": {"type": "default"}}] if self._cache else []),
            ],
            "messages": [{"role": "user", "content": [{"text": user}]}],
            "inferenceConfig": {"maxTokens": max_tokens, "temperature": 0},
            "toolConfig": {
                "tools": [
                    {
                        "toolSpec": {
                            "name": tool.name,
                            "description": tool.description,
                            "inputSchema": {"json": tool.schema},
                        }
                    }
                ],
                "toolChoice": {"tool": {"name": tool.name}},
            },
        }
        if self._guardrail:
            request["guardrailConfig"] = self._guardrail
        started = time.monotonic()
        resp = self._send(request, model_id)
        if resp.get("stopReason") == "guardrail_intervened":
            raise LLMError("blocked by guardrail")
        tool_input: dict[str, Any] | None = None
        text = ""
        for block in resp.get("output", {}).get("message", {}).get("content", []):
            if "toolUse" in block and block["toolUse"].get("name") == tool.name:
                tool_input = block["toolUse"].get("input")
            elif "text" in block:
                text += block["text"]
        usage = resp.get("usage", {})
        tokens_in, tokens_out = int(usage.get("inputTokens", 0)), int(usage.get("outputTokens", 0))
        # counts only: never the question, the passages or the answer
        log.info(
            "model_call model=%s input_tokens=%d output_tokens=%d latency_ms=%d",
            model_id,
            tokens_in,
            tokens_out,
            int((time.monotonic() - started) * 1000),
        )
        return LLMResult(tool_input, text, tokens_in, tokens_out)

    def _send(self, request: dict[str, Any], model_id: str) -> dict[str, Any]:
        """One request, retried with exponential backoff and jitter on throttling/unavailable."""
        for attempt in range(1, MAX_ATTEMPTS + 1):
            self._cap_fn(self._daily_cap)  # every real request counts toward the cap
            try:
                resp: dict[str, Any] = self._client.converse(**request)
                return resp
            except Exception as exc:  # noqa: BLE001 (any SDK or network failure becomes LLMError)
                code = _error_code(exc)
                if code == "AccessDeniedException":
                    hint = access_denied_hint(_error_message(exc))
                    raise LLMAccessDenied(f"access denied for {model_id}: {hint}") from exc
                if code in {
                    "ExpiredTokenException",
                    "InvalidClientTokenId",
                    "ExpiredToken",
                    "AuthFailure",
                } or type(exc).__name__ in {
                    "NoCredentialsError",
                    "TokenRetrievalError",
                    "RefreshWithMFAUnsupportedError",
                }:
                    raise LLMCredentialError(
                        f"AWS credentials invalid or expired for {model_id}"
                    ) from exc
                if code in RETRY_CODES and attempt < MAX_ATTEMPTS:
                    delay = min(MAX_DELAY_S, BASE_DELAY_S * 2 ** (attempt - 1))
                    delay = random.uniform(0, delay)  # noqa: S311 (jitter, not security)
                    log.warning(
                        "model_retry model=%s code=%s attempt=%d wait_s=%.2f",
                        model_id,
                        code,
                        attempt,
                        delay,
                    )
                    self._sleep(delay)
                    continue
                raise LLMError(f"model call failed: {code or type(exc).__name__}") from exc
        raise LLMError("model call failed")  # unreachable; keeps the type checker honest


def _error_code(exc: Exception) -> str:
    response = getattr(exc, "response", None)
    if isinstance(response, dict):
        return str(response.get("Error", {}).get("Code", ""))
    return ""


def _error_message(exc: Exception) -> str:
    response = getattr(exc, "response", None)
    if isinstance(response, dict):
        return str(response.get("Error", {}).get("Message", ""))
    return str(exc)
