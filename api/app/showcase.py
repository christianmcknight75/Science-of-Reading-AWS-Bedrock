"""Render entrypoint with one set of local privacy and retrieval models."""

import logging
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

import anyio
import psycopg
from fastapi import FastAPI, HTTPException

from .config import get_settings
from .embedding import get_query_embedder
from .main import app
from .redact import get_redactor

log = logging.getLogger(__name__)


@asynccontextmanager
async def lifespan(_: FastAPI) -> AsyncIterator[None]:
    if get_settings().auth_mode != "supabase":
        raise RuntimeError("The showcase entrypoint requires Supabase Auth")
    # Load both once so concurrent requests cannot initialize duplicate models.
    anyio.to_thread.current_default_thread_limiter().total_tokens = 4
    get_redactor().redact("Practice phonics.")
    get_query_embedder().embed_query("phonics")
    log.info("Showcase privacy and embedding models ready")
    yield


app.router.lifespan_context = lifespan


@app.get("/readyz", include_in_schema=False)
def ready() -> dict[str, str]:
    try:
        with psycopg.connect(get_settings().database_url, connect_timeout=3) as conn:
            conn.execute("SELECT 1 FROM daily_model_calls LIMIT 1")
            conn.execute("SELECT 1 FROM retrievable_passages LIMIT 1")
    except psycopg.Error:
        raise HTTPException(503, "Showcase database is unavailable.") from None
    return {"status": "ready"}
