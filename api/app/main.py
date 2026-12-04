"""Reading Helper API."""

from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from typing import Any

import psycopg
from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from psycopg.rows import dict_row

from . import modelconfig
from .accounts import router as accounts_router
from .activities import router as activities_router
from .activity import router as activity_router
from .admin import router as admin_router
from .auth import validate_startup
from .behaviors import router as behaviors_router
from .check_mine import router as check_mine_router
from .config import get_settings
from .embedding import get_query_embedder
from .features_api import router as features_router
from .grades import router as grades_router
from .groups import router as groups_router
from .learning import router as learning_router
from .library import router as library_router
from .me import router as me_router
from .plans import router as plans_router
from .qa import router as qa_router
from .redact import get_redactor
from .school_templates import router as templates_router
from .speech import router as speech_router
from .training_files import router as training_files_router


@asynccontextmanager
async def _lifespan(_app: FastAPI) -> AsyncIterator[None]:
    # On AWS this refuses to start without the sign-in key from Secrets Manager (no dev fallback).
    validate_startup(get_settings())
    # Pre-load the embedding model and PII redactor so the first request is fast.
    get_query_embedder()
    get_redactor()
    yield


app = FastAPI(title="Reading Helper API", version="0.1.0", lifespan=_lifespan)
app.add_middleware(
    CORSMiddleware,
    allow_origins=[o.strip() for o in get_settings().cors_origins.split(",") if o.strip()],
    allow_methods=["GET", "POST", "PUT", "DELETE"],
    allow_headers=["Authorization", "Content-Type"],
)
app.include_router(admin_router)
app.include_router(accounts_router)
app.include_router(qa_router)
app.include_router(features_router)
app.include_router(grades_router)
app.include_router(groups_router)
app.include_router(library_router)
app.include_router(check_mine_router)
app.include_router(plans_router)
app.include_router(me_router)
app.include_router(learning_router)
app.include_router(training_files_router)
app.include_router(behaviors_router)
app.include_router(activities_router)
app.include_router(templates_router)
app.include_router(activity_router)
app.include_router(speech_router)


@app.get("/health")
def health() -> dict[str, Any]:
    """Check database, library (passage count), and model config. No AWS calls."""
    s = get_settings()
    import logging

    _hlog = logging.getLogger(__name__)

    db_ok = False
    passage_count = 0
    try:
        with psycopg.connect(s.database_url, connect_timeout=3, row_factory=dict_row) as c:
            row = c.execute("SELECT COUNT(*) AS n FROM passages").fetchone()
            passage_count = int(row["n"]) if row else 0
            db_ok = True
    except Exception as exc:  # noqa: BLE001
        _hlog.debug("health db check failed: %s", exc)

    gen_model = ""
    check_model = ""
    try:
        gen_model = modelconfig.model_id("generation")
        check_model = modelconfig.model_id("claim_check")
    except Exception as exc:  # noqa: BLE001
        _hlog.debug("health model config failed: %s", exc)

    return {
        "status": "ok" if (db_ok and passage_count > 0) else "degraded",
        "db": "ok" if db_ok else "error",
        "library": {"passages": passage_count, "ok": passage_count > 0},
        "models": {"generation": gen_model, "claim_check": check_model},
    }


@app.exception_handler(RequestValidationError)
async def _bad_input(request: Request, exc: RequestValidationError) -> JSONResponse:
    """Teachers see `detail`, so for them it is one plain sentence, not a validation list.
    The admin review page is for reviewers, who need to know what to fix: there `detail` is a list
    of problems, one short sentence each (the same shape as the approval checks)."""
    if request.url.path.startswith("/admin"):
        return JSONResponse(status_code=422, content={"detail": _problems(exc)})
    return JSONResponse(
        status_code=422,
        content={"detail": "Please check what you entered and try again."},
    )


def _problems(exc: RequestValidationError) -> list[str]:
    out: list[str] = []
    for err in exc.errors():
        field = " ".join(str(p).replace("_", " ") for p in err["loc"] if p not in ("body", "query"))
        msg = str(err.get("msg", "is not valid")).removeprefix("Value error, ")
        out.append(f"{field}: {msg}" if field else msg)
    return out or ["Please check what you entered and try again."]
