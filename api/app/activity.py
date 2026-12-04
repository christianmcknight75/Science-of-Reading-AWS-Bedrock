"""Your activity: a teacher's own counts, by week. GET /api/me/activity?month=YYYY-MM.

Counts only: no question text, no names, no student data. It is private to the teacher: every
query is scoped to the signed-in account and no admin endpoint reads this table.
"""

from __future__ import annotations

import re
from collections import Counter
from datetime import UTC, date, datetime, timedelta
from typing import Any

import psycopg
from fastapi import APIRouter, HTTPException
from pydantic import BaseModel

from .activity_log import AREAS
from .groups import Conn, User
from .schemas import DISCLAIMER

router = APIRouter(prefix="/api/me")


class Week(BaseModel):
    label: str
    start: str
    count: int


class KindSummary(BaseModel):
    total: int
    previous_total: int
    weeks: list[Week]
    note: str
    summary: str  # a text version of the chart for screen readers


class TopicCount(BaseModel):
    label: str
    count: int


class StandardCount(BaseModel):
    code: str
    plans: int


class Activity(BaseModel):
    month: str
    label: str
    previous_month: str
    next_month: str | None
    questions: KindSummary
    plans: KindSummary
    activities: KindSummary
    top_topics: list[TopicCount]
    questions_total: int
    standards: list[StandardCount]
    nothing_yet: list[str]
    disclaimer: str


def _month(value: str | None, today: date) -> date:
    if not value:
        return today.replace(day=1)
    if not re.fullmatch(r"\d{4}-(0[1-9]|1[0-2])", value):
        raise HTTPException(422, "Please pick a month like 2026-11.")
    y, m = value.split("-")
    first = date(int(y), int(m), 1)
    if first > today.replace(day=1):
        raise HTTPException(422, "That month has not happened yet.")
    return first


def _next(first: date) -> date:
    return (first.replace(day=28) + timedelta(days=4)).replace(day=1)


def _prev(first: date) -> date:
    return (first - timedelta(days=1)).replace(day=1)


def _weeks(first: date, days: list[date]) -> list[Week]:
    """Monday-to-Sunday weeks clipped to the month, each with its count."""
    last = _next(first) - timedelta(days=1)
    out: list[Week] = []
    start = first
    while start <= last:
        end = min(start + timedelta(days=6 - start.weekday()), last)
        label = f"{start:%b} {start.day}" + (f"–{end.day}" if end != start else "")
        out.append(Week(label=label, start=start.isoformat(), count=0))
        count = sum(1 for d in days if start <= d <= end)
        out[-1].count = count
        start = end + timedelta(days=1)
    return out


def _summary(noun: str, weeks: list[Week], total: int) -> str:
    parts = "; ".join(f"{w.label}: {w.count}" for w in weeks)
    return f"{total} {noun} this month. By week: {parts}."


NOUNS = {"question": "questions asked", "plan": "lesson plans made", "activity": "activities run"}


def _kind(rows: list[dict[str, Any]], prev_total: int, first: date, kind: str) -> KindSummary:
    all_mine = [r for r in rows if r["kind"] == kind]
    # Plans: count only saved drafts, not "check what I wrote" checks
    mine = [r for r in all_mine if r["how"] == "drafted"] if kind == "plan" else all_mine
    days = [r["created_at"].date() for r in mine]
    weeks = _weeks(first, days)
    note = ""
    if kind == "question" and mine:
        best = max(weeks, key=lambda w: w.count)
        note = f"Your busiest week was {best.label}."
    elif kind == "plan" and mine:
        checked = sum(1 for r in all_mine if r["how"] == "checked")
        if checked:
            times = "time" if checked == 1 else "times"
            note = f"You also used 'Check what I wrote' {checked} {times} this month."
    elif kind == "activity" and mine:
        used = sum(1 for r in mine if r["how"] == "presented")
        note = f"{used} of the {len(mine)} were put on the class board."
    return KindSummary(
        total=len(mine),
        previous_total=prev_total,
        weeks=weeks,
        note=note,
        summary=_summary(NOUNS[kind], weeks, len(mine)),
    )


def build(
    conn: psycopg.Connection[dict[str, Any]], owner: str, month: str | None, today: date
) -> Activity:
    first = _month(month, today)
    nxt, prv = _next(first), _prev(first)
    window = (
        datetime(prv.year, prv.month, 1, tzinfo=UTC),
        datetime(nxt.year, nxt.month, 1, tzinfo=UTC),
    )
    rows = conn.execute(
        "SELECT kind, how, topics, areas, standard_code, created_at FROM activity_events "
        "WHERE owner = %s AND created_at >= %s AND created_at < %s",
        (owner, *window),
    ).fetchall()
    cut = datetime(first.year, first.month, 1, tzinfo=UTC)
    this = [r for r in rows if r["created_at"] >= cut]
    before = Counter(r["kind"] for r in rows if r["created_at"] < cut)
    topics = Counter(t for r in this if r["kind"] == "question" for t in r["topics"])
    standards = Counter(
        r["standard_code"]
        for r in this
        if r["kind"] == "plan" and r["how"] == "drafted" and r["standard_code"]
    )
    seen_areas = {a for r in this for a in r["areas"]}
    q_total = sum(1 for r in this if r["kind"] == "question")
    shown_next = None if nxt > today.replace(day=1) else f"{nxt:%Y-%m}"
    return Activity(
        month=f"{first:%Y-%m}",
        label=f"{first:%B %Y}",
        previous_month=f"{prv:%Y-%m}",
        next_month=shown_next,
        questions=_kind(this, before["question"], first, "question"),
        plans=_kind(this, before["plan"], first, "plan"),
        activities=_kind(this, before["activity"], first, "activity"),
        top_topics=[TopicCount(label=k, count=v) for k, v in topics.most_common(6)],
        questions_total=q_total,
        standards=[StandardCount(code=k, plans=v) for k, v in standards.most_common(8)],
        nothing_yet=[a for a in AREAS if a not in seen_areas],
        disclaimer=DISCLAIMER,
    )


@router.get("/activity", response_model=Activity)
def my_activity(user: User, conn: Conn, month: str | None = None) -> Activity:
    return build(conn, user, month, datetime.now(UTC).date())
