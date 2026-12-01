"""GET /api/library/topics: up to 3 topics the library does cover, for the "no research found"
screen. Ranked by similarity to what the teacher asked (local embeddings, no model call), or in
the configured order when no question is given."""

from __future__ import annotations

import math
from functools import cache
from pathlib import Path
from typing import Annotated, Any, Literal

import psycopg
import yaml
from fastapi import APIRouter, Depends, Query
from pydantic import BaseModel

from .auth import require_user
from .embedding import QueryEmbedder
from .qa import conn_dep, get_embedder

router = APIRouter(prefix="/api")
PATH = Path(__file__).resolve().parents[2] / "config" / "library_topics.yaml"
MAX_TOPICS = 3


class LibraryTopic(BaseModel):
    id: str
    title: str
    ask: str  # a ready-to-run question


@cache
def _topics() -> list[dict[str, Any]]:
    data = yaml.safe_load(PATH.read_text())
    topics = data["topics"] if isinstance(data, dict) else []
    return [dict(t) for t in topics]


_cache: dict[int, tuple[QueryEmbedder, dict[str, list[float]]]] = {}


def _topic_vectors(embedder: QueryEmbedder) -> dict[str, list[float]]:
    """One set of topic vectors per embedder object (the entry keeps the embedder alive, so its
    id cannot be reused). A stand-in embedder in a test never poisons the real one."""
    hit = _cache.get(id(embedder))
    if hit is None:
        vecs = {t["id"]: embedder.embed_query(f"{t['title']}. {t['about']}") for t in _topics()}
        hit = _cache[id(embedder)] = (embedder, vecs)
        if len(_cache) > 8:
            _cache.pop(next(iter(_cache)))
    return hit[1]


def _cos(a: list[float], b: list[float]) -> float:
    na, nb = math.sqrt(sum(x * x for x in a)), math.sqrt(sum(x * x for x in b))
    return sum(x * y for x, y in zip(a, b, strict=True)) / (na * nb) if na and nb else 0.0


def rank(embedder: QueryEmbedder, q: str | None) -> list[LibraryTopic]:
    topics = _topics()
    if q and q.strip():
        qv = embedder.embed_query(q.strip())
        vectors = _topic_vectors(embedder)
        scored = [(-_cos(qv, vectors[t["id"]]), i, t) for i, t in enumerate(topics)]
        topics = [t for _, _, t in sorted(scored, key=lambda x: (x[0], x[1]))]
    return [LibraryTopic(id=t["id"], title=t["title"], ask=t["ask"]) for t in topics[:MAX_TOPICS]]


class StandardOut(BaseModel):
    code: str
    grade: str
    strand: str
    text: str


@router.get("/standards", response_model=list[StandardOut])
def standards(
    user: Annotated[str, Depends(require_user)],
    conn: Annotated[psycopg.Connection[dict[str, Any]], Depends(conn_dep)],
    grade: Annotated[Literal["K", "1", "2", "3"] | None, Query()] = None,
) -> list[StandardOut]:
    """The loaded state standards (empty until the Mississippi file arrives, OPEN_QUESTIONS 3)."""
    rows = conn.execute(
        "SELECT standard_id, grade, domain, description FROM standards "
        "WHERE (%s::text IS NULL OR grade = %s) ORDER BY grade, standard_id",
        (grade, grade),
    ).fetchall()
    return [
        StandardOut(
            code=r["standard_id"], grade=r["grade"], strand=r["domain"], text=r["description"]
        )
        for r in rows
    ]


@router.get("/library/topics", response_model=list[LibraryTopic])
def library_topics(
    user: Annotated[str, Depends(require_user)],
    embedder: Annotated[QueryEmbedder, Depends(get_embedder)],
    q: Annotated[str | None, Query(max_length=300)] = None,
) -> list[LibraryTopic]:
    return rank(embedder, q)


class ResearchUpdated(BaseModel):
    research_updated: str | None  # ISO date of the newest approved source, or None


@router.get("/library/updated", response_model=ResearchUpdated)
def research_updated(
    conn: Annotated[psycopg.Connection[dict[str, Any]], Depends(conn_dep)],
) -> ResearchUpdated:
    """When the research library last changed, for the footer. Public: it is only a date."""
    row = conn.execute(
        "SELECT max(approved_at) AS d FROM sources WHERE status = 'approved'"
    ).fetchone()
    return ResearchUpdated(
        research_updated=row["d"].date().isoformat() if row and row["d"] else None
    )
