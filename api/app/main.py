"""Reading Helper API. Phase 0: health check only."""

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from .accounts import router as accounts_router
from .activities import router as activities_router
from .activity import router as activity_router
from .admin import router as admin_router
from .behaviors import router as behaviors_router
from .check_mine import router as check_mine_router
from .config import get_settings
from .features_api import router as features_router
from .grades import router as grades_router
from .groups import router as groups_router
from .learning import router as learning_router
from .library import router as library_router
from .me import router as me_router
from .plans import router as plans_router
from .qa import router as qa_router
from .school_templates import router as templates_router
from .speech import router as speech_router

app = FastAPI(title="Reading Helper API", version="0.1.0")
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
app.include_router(behaviors_router)
app.include_router(activities_router)
app.include_router(templates_router)
app.include_router(activity_router)
app.include_router(speech_router)


@app.get("/health")
def health() -> dict[str, str]:
    return {"status": "ok"}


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
