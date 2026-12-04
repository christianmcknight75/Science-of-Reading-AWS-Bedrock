"""Fakes so the whole Q&A engine runs with no AWS, no model download and no database."""

from __future__ import annotations

import datetime as dt
from typing import Any

from app.llm import LLMError, LLMResult, ToolSpec
from app.schemas import Passage

P1_TEXT = (
    "Teach students to blend letter sounds to read words. Blending means pushing the sounds "
    "together smoothly so the word can be heard and recognized."
)
P2_TEXT = "Explicit instruction in phonics helps beginning readers decode unfamiliar words."


def passage(pid: str = "src_0011_p001", **kw: Any) -> Passage:
    base: dict[str, Any] = {
        "passage_id": pid,
        "source_id": pid.split("_p")[0],
        "source_title": "Foundational Skills (IES Practice Guide)",
        "source_type": "practice_guide",
        "evidence_role": "primary",
        "evidence_rating": "Strong",
        "year": 2016,
        "section": "Recommendation 2",
        "page_label": "20",
        "page_end_label": "20",
        "text": P1_TEXT,
        "similarity": 0.8,
        "source_url": "https://ies.ed.gov/ncee/wwc/PracticeGuide/21",
    }
    base.update(kw)
    return Passage(**base)


class FakeLLM:
    """Returns scripted tool output by tool name and records every call."""

    def __init__(
        self,
        answer: dict[str, Any] | None = None,
        checks: list[str] | str | None = "supported",
        fail_answer: bool = False,
        fail_check: bool = False,
        scripts: dict[str, Any] | None = None,
        step_verdicts: list[str] | str | None = "consistent",
    ) -> None:
        # scripts: tool name -> payload, or a list of payloads handed out one per call
        self.scripts = scripts or {}
        self.counts: dict[str, int] = {}
        self.answer = answer
        self.checks = checks
        self.fail_answer = fail_answer
        self.fail_check = fail_check
        self.step_verdicts = step_verdicts  # verdict for each class step in a claim check
        self.calls: list[dict[str, Any]] = []

    def converse(
        self, *, model_id: str, system: str, user: str, max_tokens: int, tool: ToolSpec
    ) -> LLMResult:
        self.calls.append(
            {"model_id": model_id, "tool": tool.name, "user": user, "max_tokens": max_tokens}
        )
        if tool.name in self.scripts:
            payload = self.scripts[tool.name]
            n = self.counts.get(tool.name, 0)
            self.counts[tool.name] = n + 1
            if isinstance(payload, list):
                payload = payload[min(n, len(payload) - 1)]
            return LLMResult(payload, "", 1500, 300)
        if tool.name == "submit_answer":
            if self.fail_answer:
                raise LLMError("boom")
            return LLMResult(self.answer, "", 1000, 200)
        if self.fail_check:
            raise LLMError("boom")
        n = user.count("<claim index=")
        verdicts = self.checks if isinstance(self.checks, list) else [self.checks] * n
        items = [{"index": i, "verdict": v} for i, v in enumerate(verdicts)]
        n_steps = user.count("<step index=")
        sv = self.step_verdicts
        step_items = [
            {"index": i, "verdict": sv[i] if isinstance(sv, list) else sv} for i in range(n_steps)
        ]
        result: dict[str, Any] = {"checks": items}
        if sv is not None:
            result["step_checks"] = step_items
        return LLMResult(result, "", 500, 50)


class Cursor:
    def __init__(self, rows: list[dict[str, Any]]) -> None:
        self._rows = rows

    def fetchone(self) -> dict[str, Any] | None:
        return self._rows[0] if self._rows else None

    def fetchall(self) -> list[dict[str, Any]]:
        return self._rows


class FakeConn:
    """Stands in for the database: the engine only needs the query_log insert and two selects."""

    def __init__(self, myth_rows: list[dict[str, Any]] | None = None) -> None:
        self.logged: list[tuple[Any, ...]] = []
        self.myth_rows = myth_rows or []
        self.commits = 0
        self.feedback: list[Any] = []
        self.known_ids: set[int] = {1}
        self.model_calls = 0  # stands in for today's row in daily_model_calls; new per FakeConn

    def execute(self, sql: str, params: Any = None) -> Cursor:
        if "INSERT INTO query_log" in sql and "'feedback'" in sql:
            self.feedback.append(("unlinked", params[0]))
            return Cursor([])
        if "INSERT INTO query_log" in sql:
            self.logged.append(params)
            return Cursor([{"id": len(self.logged)}])
        if "UPDATE query_log" in sql:
            self.feedback.append(params)
            return Cursor([{"id": params[1]}] if params[1] in self.known_ids else [])
        if "INSERT INTO activity_events" in sql:
            self.activity = getattr(self, "activity", [])
            self.activity.append(params)
            return Cursor([])
        if "SELECT calls FROM daily_model_calls" in sql:
            return Cursor([{"calls": self.model_calls}] if self.model_calls else [])
        if "INSERT INTO daily_model_calls" in sql:
            self.model_calls += 1
            return Cursor([{"calls": self.model_calls}])
        if "FROM teacher_passages" in sql or "FROM (SELECT tp.*" in sql:
            return Cursor([])  # no uploaded training files
        if "FROM teacher_settings" in sql:
            return Cursor([])
        if "FROM myths" in sql:
            return Cursor(self.myth_rows)
        if "max(approved_at)" in sql:
            return Cursor([{"d": dt.datetime(2026, 11, 19, tzinfo=dt.UTC)}])
        raise AssertionError(f"unexpected SQL: {sql[:60]}")

    def commit(self) -> None:
        self.commits += 1


class FakeEmbedder:
    def embed_query(self, text: str) -> list[float]:
        return [0.0] * 384

    def embed_documents(self, texts: list[str]) -> list[list[float]]:
        return [[0.0] * 384 for _ in texts]


class NameRedactor:
    """Masks the name 'Jamal' so tests can prove the raw name never reaches the model or log."""

    def redact(self, text: str) -> str:
        return text.replace("Jamal", "[PERSON]")
