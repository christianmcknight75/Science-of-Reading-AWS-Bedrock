"""POST /api/ask: the Q&A endpoint. Off until QA_ENABLED=true (kill switch)."""

from __future__ import annotations

from collections.abc import Iterator
from functools import lru_cache
from typing import Annotated, Any

import psycopg
from fastapi import APIRouter, Depends, HTTPException

from . import modelconfig
from .activity_log import record
from .auth import require_user
from .config import Settings, get_settings
from .daily_cap import DB_CALL_CAP
from .db import get_conn
from .embedding import QueryEmbedder, get_query_embedder
from .engine import Engine
from .fake_llm import LocalFakeLLM
from .llm import CALL_CAP, LLM, BedrockLLM
from .ratelimit import RateLimiter
from .redact import Redactor, get_redactor
from .schemas import AnswerResponse, AskRequest
from .style import style_of

router = APIRouter(prefix="/api")


@lru_cache(maxsize=1)
def _limiter(max_per_minute: int) -> RateLimiter:
    return RateLimiter(max_per_minute)


def get_llm(
    s: Annotated[Settings, Depends(get_settings)],
    conn: Annotated[psycopg.Connection[dict[str, Any]], Depends(conn_dep)] = None,  # type: ignore[assignment]
) -> LLM:
    if s.llm_mode == "fake":
        if s.auth_mode == "cognito":  # a stand-in model must never sit behind real sign-in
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
                raise HTTPException(
                    503,
                    "Reading Helper has reached its limit for today. Please try again tomorrow.",
                )
        except HTTPException:
            raise
        except Exception as err:
            # DailyCapReached from DB_CALL_CAP.check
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
    engine = Engine(conn, llm, embedder, redactor, s, style=style_of(conn, user))
    answer = engine.ask(req)
    record(conn, user, "question", text=redactor.redact(req.question))  # counts only
    conn.commit()
    return answer
