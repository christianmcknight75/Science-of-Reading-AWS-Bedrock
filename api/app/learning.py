"""My learning: saved answers (with grade and topic filters), the teacher's own list of trainings,
and the research library (what is in it, and a way to browse the passages).

Saved answers and trainings belong to the teacher alone. The trainings list is a personal
reference, not a record of PD credit, and nothing reports it to anyone.
"""

from __future__ import annotations

import re
from typing import Any, Literal

from fastapi import APIRouter, HTTPException, Response
from pydantic import BaseModel, Field

from .activity_log import classify
from .config import get_settings
from .features import BadInput
from .groups import Conn, Red, User, _iso
from .privacy import clean_text
from .training_files import TrainingFileOut, files_for

router = APIRouter(prefix="/api")
PROVIDERS = {
    "state": "State department of education",
    "district": "District",
    "school": "School",
    "online": "Online course",
    "other": "Other",
}
_WHEN = re.compile(r"^(Spring|Summer|Fall|Winter|[A-Z][a-z]{2,8}) (19|20)\d\d$")
MAX_TRAININGS = 40


# ------------------------------------------------------------------ saved answers
class SavedAnswer(BaseModel):
    id: int
    title: str
    summary: str
    evidence_label: str
    mixed: bool
    myth_flagged: bool
    grade: str | None
    topics: list[str]
    created_at: str


class SavedList(BaseModel):
    count: int
    items: list[SavedAnswer]
    grades: list[str]  # grades present, for the filter chips
    topics: list[str]  # topics present, for the filter chips


def _summary(payload: dict[str, Any]) -> str:
    text = str(payload.get("short_answer") or payload.get("message") or "")
    first = re.split(r"(?<=[.!?])\s", text.strip(), maxsplit=1)[0]
    return first[:220]


@router.get("/saved-items", response_model=SavedList)
def list_saved(
    user: User, conn: Conn, kind: Literal["answer", "story"] = "answer",
    grade: str | None = None, topic: str | None = None,
) -> SavedList:  # fmt: skip
    rows = conn.execute(
        "SELECT id, title, payload, grade, created_at FROM saved_items "
        "WHERE owner = %s AND kind = %s ORDER BY created_at DESC, id DESC LIMIT 200",
        (user, kind),
    ).fetchall()
    every = [
        SavedAnswer(
            id=r["id"],
            title=r["title"],
            summary=_summary(r["payload"]),
            evidence_label=str(r["payload"].get("evidence_label", "")),
            mixed=bool(r["payload"].get("mixed")),
            myth_flagged=bool(r["payload"].get("watch_out")),
            grade=r["grade"],
            topics=classify(r["title"])[0],
            created_at=_iso(r["created_at"]),
        )
        for r in rows
    ]
    shown = [
        a for a in every if (not grade or a.grade == grade) and (not topic or topic in a.topics)
    ]
    return SavedList(
        count=len(shown),
        items=shown,
        grades=sorted({a.grade for a in every if a.grade}),
        topics=sorted({t for a in every for t in a.topics}),
    )


# ------------------------------------------------------------------ trainings I've done
class TrainingIn(BaseModel):
    title: str = Field(min_length=1, max_length=80)
    provider_kind: Literal["state", "district", "school", "online", "other"]
    when_label: str = Field(min_length=4, max_length=20)  # "Spring 2024"


class TrainingOut(BaseModel):
    id: int
    title: str
    provider_kind: str
    provider_label: str
    when_label: str
    note: str = "Added by you."
    files: list[TrainingFileOut] = []


class TrainingList(BaseModel):
    items: list[TrainingOut]
    note: str = (
        "This is your own list, for your own reference. It is not a record of PD credit and is "
        "never reported to anyone."
    )


def _training(r: dict[str, Any]) -> TrainingOut:
    return TrainingOut(
        id=r["id"],
        title=r["title"],
        provider_kind=r["provider_kind"],
        provider_label=PROVIDERS[r["provider_kind"]],
        when_label=r["when_label"],
    )


@router.get("/me/trainings", response_model=TrainingList)
def list_trainings(user: User, conn: Conn) -> TrainingList:
    rows = conn.execute(
        "SELECT * FROM my_trainings WHERE owner = %s ORDER BY id DESC", (user,)
    ).fetchall()
    files = files_for(conn, user, [int(r["id"]) for r in rows])
    items = [_training(r) for r in rows]
    for t in items:
        t.files = files.get(t.id, [])
    return TrainingList(items=items)


@router.post("/me/trainings", response_model=TrainingOut, status_code=201)
def add_training(body: TrainingIn, user: User, conn: Conn, red: Red) -> TrainingOut:
    try:
        title = clean_text(red, body.title, limit=80)
        if not title:
            raise BadInput("Please give the training a name.")
    except BadInput as exc:
        raise HTTPException(422, str(exc)) from exc
    when = " ".join(body.when_label.split())
    if not _WHEN.match(when):
        raise HTTPException(422, "Please write when it was like 'Spring 2024' or 'August 2026'.")
    n = conn.execute("SELECT count(*) AS n FROM my_trainings WHERE owner = %s", (user,)).fetchone()
    if n and int(n["n"]) >= MAX_TRAININGS:
        raise HTTPException(422, f"You can keep up to {MAX_TRAININGS} trainings. Remove one first.")
    row = conn.execute(
        "INSERT INTO my_trainings (owner, title, provider_kind, when_label) "
        "VALUES (%s, %s, %s, %s) RETURNING *",
        (user, title, body.provider_kind, when),
    ).fetchone()
    conn.commit()
    if row is None:
        raise RuntimeError("the database returned no row")
    return _training(row)


@router.delete("/me/trainings/{tid}", status_code=204)
def delete_training(tid: int, user: User, conn: Conn) -> Response:
    row = conn.execute(
        "DELETE FROM my_trainings WHERE id = %s AND owner = %s RETURNING id", (tid, user)
    ).fetchone()
    if row is None:
        raise HTTPException(404, "I could not find that training.")
    conn.commit()
    return Response(status_code=204)


# ------------------------------------------------------------------ research library
class LibrarySource(BaseModel):
    source_id: str
    title: str
    publisher: str | None
    year: int | None
    source_type: str
    status: Literal["current", "foundational"]
    passages: int
    quote_only: bool = False  # CC BY-NC-ND: answers only ever quote it word for word
    url: str | None = None  # the original publication


class Library(BaseModel):
    total: int
    current: int
    foundational: int
    recent_years: int
    note: str
    sources: list[LibrarySource]


class LibraryPassage(BaseModel):
    passage_id: str
    section: str | None
    page: str | None
    text: str


class PassagePage(BaseModel):
    source: LibrarySource
    total: int
    offset: int
    passages: list[LibraryPassage]


_SOURCES_SQL = """
SELECT s.source_id, s.title, s.publisher, s.url, s.year, s.source_type, s.foundational_allow_list,
       count(rp.passage_id) AS passages, bool_or(rp.quote_only) AS quote_only
FROM sources s JOIN retrievable_passages rp USING (source_id)
WHERE s.status = 'approved' {where}
GROUP BY s.source_id ORDER BY s.foundational_allow_list, s.year DESC NULLS LAST, s.source_id
"""


def _source(r: dict[str, Any]) -> LibrarySource:
    return LibrarySource(
        source_id=r["source_id"],
        title=r["title"],
        publisher=r["publisher"],
        year=r["year"],
        source_type=r["source_type"],
        status="foundational" if r["foundational_allow_list"] else "current",
        passages=int(r["passages"]),
        quote_only=bool(r["quote_only"]),
        url=r["url"],
    )


@router.get("/library/sources", response_model=Library)
def library(user: User, conn: Conn) -> Library:
    rows = conn.execute(_SOURCES_SQL.format(where="")).fetchall()
    out = [_source(r) for r in rows]
    years = get_settings().recent_years
    return Library(
        total=len(out),
        current=sum(1 for s in out if s.status == "current"),
        foundational=sum(1 for s in out if s.status == "foundational"),
        recent_years=years,
        note=f"The last {years} years, plus a short list of foundational federal documents kept "
        "regardless of age. Nothing is pulled from the open web.",
        sources=out,
    )


@router.get("/library/sources/{source_id}/passages", response_model=PassagePage)
def browse(source_id: str, user: User, conn: Conn, offset: int = 0, limit: int = 10) -> PassagePage:
    row = conn.execute(_SOURCES_SQL.format(where="AND s.source_id = %s"), (source_id,)).fetchone()
    if row is None:
        raise HTTPException(404, "I could not find that source in the library.")
    offset, limit = max(0, offset), max(1, min(limit, 25))
    rows = conn.execute(
        "SELECT passage_id, section, page_label, text FROM retrievable_passages "
        "WHERE source_id = %s ORDER BY page NULLS LAST, passage_id LIMIT %s OFFSET %s",
        (source_id, limit, offset),
    ).fetchall()
    src = _source(row)
    return PassagePage(
        source=src,
        total=src.passages,
        offset=offset,
        passages=[
            LibraryPassage(
                passage_id=r["passage_id"],
                section=r["section"],
                page=r["page_label"],
                text=r["text"],
            )
            for r in rows
        ],
    )
