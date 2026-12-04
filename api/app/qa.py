"""POST /api/ask and POST /api/ask-stream: Q&A endpoints.

Off until QA_ENABLED=true (kill switch).
"""

from __future__ import annotations

import asyncio
import json
import logging
from collections.abc import AsyncIterator, Callable, Iterator
from contextlib import AbstractContextManager
from functools import lru_cache
from typing import Annotated, Any

import psycopg
from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import StreamingResponse
from psycopg.rows import dict_row

from . import modelconfig
from .activity_log import record
from .auth import require_user
from .config import Settings, get_settings
from .daily_cap import DB_CALL_CAP
from .db import get_conn
from .embedding import QueryEmbedder, get_query_embedder
from .engine import Engine
from .fake_llm import LocalFakeLLM
from .llm import CALL_CAP, LLM, BedrockLLM, DailyCapReached
from .ratelimit import RateLimiter
from .redact import Redactor, get_redactor
from .schemas import AnswerResponse, AskRequest
from .style import style_of

log = logging.getLogger(__name__)

router = APIRouter(prefix="/api")


@lru_cache(maxsize=1)
def _limiter(max_per_minute: int) -> RateLimiter:
    return RateLimiter(max_per_minute)


def get_llm(
    s: Annotated[Settings, Depends(get_settings)],
    conn: Annotated[psycopg.Connection[dict[str, Any]], Depends(conn_dep)] = None,  # type: ignore[assignment]
) -> LLM:
    if s.llm_mode == "fake":
        if s.auth_mode == "cognito" or s.auth_require_managed_key:  # never behind real sign-in
            raise HTTPException(503, "The fake model is for local development only.")
        return LocalFakeLLM()
    cap = s.daily_model_call_cap
    cap_fn = (lambda n: DB_CALL_CAP.take(conn, n)) if conn is not None else None
    return BedrockLLM(
        region=modelconfig.region(),
        profile=s.aws_profile,
        guardrail_id=s.guardrail_id,
        guardrail_version=s.guardrail_version,
        prompt_caching=modelconfig.prompt_caching(),
        daily_cap=cap,
        cap_fn=cap_fn,
    )


def get_embedder() -> QueryEmbedder:
    return get_query_embedder()


def get_redact() -> Redactor:
    return get_redactor()


def conn_dep() -> Iterator[psycopg.Connection[dict[str, Any]]]:
    yield from get_conn()


def guard(
    user: str,
    s: Settings,
    conn: psycopg.Connection[Any] | None = None,
) -> None:
    """Kill switch, then the daily cap check, then the per-user rate limit.

    When a DB connection is provided the daily cap is checked against the database
    (the authoritative counter). Otherwise falls back to the per-process counter."""
    if not s.qa_enabled:
        raise HTTPException(503, "Reading Helper is switched off right now.")
    if s.llm_mode != "fake":
        try:
            if conn is not None:
                DB_CALL_CAP.check(conn, s.daily_model_call_cap)
            elif CALL_CAP.reached(s.daily_model_call_cap):
                raise DailyCapReached("daily model call cap reached")
        except DailyCapReached as err:
            # Only the cap itself becomes this message; a database error must surface as an error,
            # not be mistaken for "limit reached".
            raise HTTPException(
                503,
                "Reading Helper has reached its limit for today. Please try again tomorrow.",
            ) from err
    if not _limiter(s.rate_limit_per_minute).allow(user):
        raise HTTPException(429, "Too many requests. Please wait a minute and try again.")


@router.post("/ask", response_model=AnswerResponse)
def ask(
    req: AskRequest,
    user: Annotated[str, Depends(require_user)],
    s: Annotated[Settings, Depends(get_settings)],
    conn: Annotated[psycopg.Connection[dict[str, Any]], Depends(conn_dep)],
    llm: Annotated[LLM, Depends(get_llm)],
    embedder: Annotated[QueryEmbedder, Depends(get_embedder)],
    redactor: Annotated[Redactor, Depends(get_redact)],
) -> AnswerResponse:
    guard(user, s, conn)
    engine = Engine(conn, llm, embedder, redactor, s, style=style_of(conn, user), owner=user)
    answer = engine.ask(req)
    record(conn, user, "question", text=redactor.redact(req.question))  # counts only
    conn.commit()
    return answer


ConnFactory = Callable[[Settings], AbstractContextManager[Any]]
LLMFactory = Callable[[Settings, Any], LLM]


def stream_conn_factory() -> ConnFactory:
    """The streaming endpoint runs the engine in a worker thread, so it opens its own connection.
    This is a dependency so tests can swap in a stand-in database."""
    return lambda s: psycopg.connect(s.database_url, row_factory=dict_row)


def stream_llm_factory() -> LLMFactory:
    """Builds the model for the worker thread (its own connection backs the daily cap)."""

    def make(s: Settings, tc: Any) -> LLM:
        if s.llm_mode == "fake":
            if s.auth_mode == "cognito" or s.auth_require_managed_key:
                raise HTTPException(503, "The fake model is for local development only.")
            return LocalFakeLLM()
        return BedrockLLM(
            region=modelconfig.region(),
            profile=s.aws_profile,
            guardrail_id=s.guardrail_id,
            guardrail_version=s.guardrail_version,
            prompt_caching=modelconfig.prompt_caching(),
            daily_cap=s.daily_model_call_cap,
            cap_fn=lambda n: DB_CALL_CAP.take(tc, n),
        )

    return make


@router.post("/ask-stream")
async def ask_stream(
    req: AskRequest,
    user: Annotated[str, Depends(require_user)],
    s: Annotated[Settings, Depends(get_settings)],
    embedder: Annotated[QueryEmbedder, Depends(get_embedder)],
    redactor: Annotated[Redactor, Depends(get_redact)],
    open_conn: Annotated[ConnFactory, Depends(stream_conn_factory)],
    make_llm: Annotated[LLMFactory, Depends(stream_llm_factory)],
) -> StreamingResponse:
    """Server-sent events stream: progress events then the final answer.

    Progress events: {"type": "progress", "stage": "...", "message": "..."}
    Result:          {"type": "result",   "result": <AnswerResponse as dict>}
    Error:           {"type": "error",    "message": "...", "status": <int>}
    """
    # Guard with in-process counter (no DB conn in async context; DB-backed cap is incremented
    # inside the engine thread via cap_fn).
    guard(user, s)

    q: asyncio.Queue[dict[str, Any]] = asyncio.Queue()
    loop = asyncio.get_running_loop()

    def _progress_cb(stage: str, message: str) -> None:
        loop.call_soon_threadsafe(
            q.put_nowait, {"type": "progress", "stage": stage, "message": message}
        )

    def _run_engine() -> None:
        try:
            with open_conn(s) as tc:
                llm = make_llm(s, tc)
                engine = Engine(
                    tc, llm, embedder, redactor, s, style=style_of(tc, user), owner=user
                )
                answer = engine.ask(req, progress_cb=_progress_cb)
                record(tc, user, "question", text=redactor.redact(req.question))
                tc.commit()
                loop.call_soon_threadsafe(
                    q.put_nowait, {"type": "result", "result": answer.model_dump()}
                )
        except HTTPException as err:
            loop.call_soon_threadsafe(
                q.put_nowait,
                {"type": "error", "message": str(err.detail), "status": err.status_code},
            )
        except Exception:
            log.exception("ask-stream engine error")
            loop.call_soon_threadsafe(
                q.put_nowait,
                {
                    "type": "error",
                    "message": "Something went wrong. Please try again.",
                    "status": 500,
                },
            )

    async def _generate() -> AsyncIterator[str]:
        task = asyncio.create_task(asyncio.to_thread(_run_engine))
        while True:
            try:
                event = await asyncio.wait_for(q.get(), timeout=90.0)
            except TimeoutError:
                yield 'data: {"type":"error","message":"That took too long. Try again."}\n\n'
                task.cancel()
                return
            yield f"data: {json.dumps(event)}\n\n"
            if event.get("type") in ("result", "error"):
                break
        try:
            await task
        except Exception as exc:  # noqa: BLE001
            log.debug("ask-stream task cleanup: %s", exc)

    return StreamingResponse(
        _generate(),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "X-Accel-Buffering": "no",
            "Connection": "keep-alive",
        },
    )
