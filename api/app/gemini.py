"""Gemini Developer API adapter for the existing structured-output engine."""

import json
from collections.abc import Callable
from typing import Any
from urllib.error import HTTPError
from urllib.request import Request

from .llm import DailyCapReached, LLMError, LLMResult, ToolSpec
from .showcase_http import open_request


class GeminiLLM:
    def __init__(self, model: str, key: str, reserve: Callable[[], None]) -> None:
        self.model = model
        self.key = key
        self.reserve = reserve

    def converse(
        self, *, model_id: str, system: str, user: str, max_tokens: int, tool: ToolSpec
    ) -> LLMResult:
        if not self.key:
            raise LLMError("Gemini is disabled")
        body = {
            "systemInstruction": {"parts": [{"text": system}]},
            "contents": [{"role": "user", "parts": [{"text": user}]}],
            "generationConfig": {
                "maxOutputTokens": max_tokens,
                "responseMimeType": "application/json",
                "responseJsonSchema": tool.schema,
            },
            "safetySettings": [
                {"category": f"HARM_CATEGORY_{category}", "threshold": "BLOCK_LOW_AND_ABOVE"}
                for category in (
                    "HARASSMENT",
                    "HATE_SPEECH",
                    "SEXUALLY_EXPLICIT",
                    "DANGEROUS_CONTENT",
                )
            ],
        }
        request = Request(
            f"https://generativelanguage.googleapis.com/v1beta/models/{self.model}:generateContent",
            data=json.dumps(body).encode(),
            headers={"Content-Type": "application/json", "x-goog-api-key": self.key},
        )
        self.reserve()
        try:
            with open_request(request, timeout=25) as response:
                payload: dict[str, Any] = json.load(response)
            candidate = payload["candidates"][0]
            if candidate["finishReason"] != "STOP":
                raise LLMError("Gemini output was blocked or incomplete")
            raw = "".join(
                part.get("text", "")
                for part in candidate["content"]["parts"]
                if not part.get("thought")
            )
            result = json.loads(raw)
            if not isinstance(result, dict):
                raise LLMError("Gemini returned an invalid result")
            usage = payload.get("usageMetadata", {})
            return LLMResult(
                result, "", usage.get("promptTokenCount", 0), usage.get("candidatesTokenCount", 0)
            )
        except HTTPError as exc:
            if exc.code == 429:
                raise DailyCapReached("Gemini quota exhausted") from None
            raise LLMError("Gemini request failed") from None
        except (OSError, ValueError, KeyError, IndexError, TypeError):
            raise LLMError("Gemini response unavailable") from None
