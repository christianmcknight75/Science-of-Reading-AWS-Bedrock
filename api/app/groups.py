"""Group folders (docs/architecture/API_CONTRACT.md).

A group is a set of kids a teacher works with: a whole
class, a reading group or an intervention group. It never holds anything about one child.

No model is called here. Every endpoint is scoped to the signed-in teacher: someone else's id is
a 404, never a 403, so ids cannot be probed. All free text goes through `privacy.clean_text`.
"""

from __future__ import annotations

import json
from collections.abc import Callable
from dataclasses import dataclass
from datetime import date
from functools import cache
from pathlib import Path
from typing import Annotated, Any, Literal

import psycopg
import yaml
from fastapi import APIRouter, Depends, HTTPException, Response
from pydantic import AfterValidator, AliasChoices, BaseModel, Field

from . import features as f
from .auth import require_user
from .counts import band
from .decodable import DecodabilityChecker
from .decodable.checker import UnknownGrapheme
from .features import BadInput
from .grades import check_grade
from .privacy import clean_list, clean_text
from .qa import conn_dep, get_redact
from .redact import Redactor
from .schemas import AnswerResponse

router = APIRouter(prefix="/api")
Conn = Annotated[psycopg.Connection[dict[str, Any]], Depends(conn_dep)]
User = Annotated[str, Depends(require_user)]
Red = Annotated[Redactor, Depends(get_redact)]

Grade = Annotated[str, AfterValidator(check_grade)]  # only grades switched on in config/grades.yaml
Color = Literal["sky", "coral", "butter", "mint", "violet", "navy"]
Outcome = Literal["worked", "so_so", "not_yet"]
SkillStatus = Literal["taught", "in_progress", "not_yet"]
ItemType = Literal["lesson_plan", "story", "answer", "activity"]
TOPICS_PATH = Path(__file__).resolve().parents[2] / "config" / "grade_topics.yaml"
MAX_GROUPS = 30
BASIC_LETTERS = tuple("s a t p i n m d c o g b h r f l u e k".split())


def route(method: str, path: str, **kw: Any) -> Callable[[Callable[..., Any]], Callable[..., Any]]:
    """Register a handler under /classes and, deprecated, under the old /groups name (kept for
    one release)."""

    def deco(fn: Callable[..., Any]) -> Callable[..., Any]:
        register = getattr(router, method)
        register(path.replace("/groups", "/classes", 1), **kw)(fn)
        register(path, deprecated=True, **kw)(fn)
        return fn

    return deco


# ------------------------------------------------------------------ grade topics
class Topic(BaseModel):
    id: str
    name: str
    area: str
    graphemes: list[str] = []


class GradeTopics(BaseModel):
    grade: Grade
    label: str
    note: str
    topics: list[Topic]


@cache
def _topics_file() -> dict[str, Any]:
    data = yaml.safe_load(TOPICS_PATH.read_text())
    if not isinstance(data, dict):
        raise ValueError("grade_topics.yaml: expected a mapping")
    return data


def grade_topics(grade: str) -> list[Topic]:
    return [Topic(**t) for t in _topics_file()["grades"].get(grade, [])]


# ------------------------------------------------------------------ models
class SkillIn(BaseModel):
    skill_key: str = Field(min_length=1, max_length=40)
    status: SkillStatus


class SkillOut(SkillIn):
    updated_at: str


class SupportIn(BaseModel):
    label: str = Field(min_length=1, max_length=40)
    count: int | None = Field(default=None, ge=0, le=60)


class SupportOut(BaseModel):
    label: str
    count: int | None  # never 1 or 2
    few: bool  # "a few": the count was 1 or 2 and is not stored


class GroupIn(BaseModel):
    """A class: a set of kids and what they are working on. `focus_skills` is "working on"
    (also accepted as `working_on`). /api/groups is a deprecated alias for /api/classes."""

    name: str = Field(min_length=1, max_length=60)
    grade: Grade
    color: Color = "sky"
    focus_skills: list[str] = Field(
        default=[], max_length=8, validation_alias=AliasChoices("focus_skills", "working_on")
    )
    schedule_label: str | None = Field(default=None, max_length=40)
    readers: int | None = Field(default=None, ge=0, le=60)
    supports: list[SupportIn] = Field(default=[], max_length=8)


class ItemIn(BaseModel):
    item_type: ItemType
    item_id: int
    used_on: date | None = None
    outcome: Outcome | None = None
    note: str | None = Field(default=None, max_length=200)


class ItemUpdate(BaseModel):
    outcome: Outcome | None = None
    note: str | None = Field(default=None, max_length=200)


class ItemOut(BaseModel):
    id: int
    item_type: ItemType
    item_id: int
    title: str
    used_on: str
    outcome: Outcome | None
    note: str | None


class GroupOut(BaseModel):
    id: int
    name: str
    grade: Grade
    color: str
    focus_skills: list[str]
    working_on: list[str]  # the same list under the name the screens use
    schedule_label: str | None
    readers: int | None  # never 1 or 2
    readers_few: bool
    supports: list[SupportOut]
    skills: list[SkillOut]
    item_count: int
    created_at: str
    updated_at: str


class GroupDetail(GroupOut):
    items: list[ItemOut]


class ReviewItem(BaseModel):
    item_type: ItemType
    item_id: int
    title: str
    used_on: str


class NextSuggestion(BaseModel):
    topic: Topic | None
    review: list[ReviewItem]
    reason: str


class SkillsUpdate(BaseModel):
    skills: list[SkillIn] = Field(max_length=60)


# ------------------------------------------------------------------ data access
def _iso(v: Any) -> str:
    return v.isoformat() if hasattr(v, "isoformat") else str(v)


def _own(conn: psycopg.Connection[dict[str, Any]], gid: int, owner: str) -> dict[str, Any]:
    row = conn.execute("SELECT * FROM groups WHERE id = %s AND owner = %s", (gid, owner)).fetchone()
    if row is None:
        raise HTTPException(404, "I could not find that group.")
    return row


def skills_of(conn: psycopg.Connection[dict[str, Any]], gid: int) -> list[SkillOut]:
    rows = conn.execute(
        "SELECT skill_key, status, updated_at FROM group_skills WHERE group_id = %s "
        "ORDER BY skill_key",
        (gid,),
    ).fetchall()
    return [
        SkillOut(skill_key=r["skill_key"], status=r["status"], updated_at=_iso(r["updated_at"]))
        for r in rows
    ]


def supports_of(conn: psycopg.Connection[dict[str, Any]], gid: int) -> list[SupportOut]:
    rows = conn.execute(
        "SELECT label, count, few FROM group_supports WHERE group_id = %s ORDER BY position, id",
        (gid,),
    ).fetchall()
    return [SupportOut(label=r["label"], count=r["count"], few=r["few"]) for r in rows]


def _group_out(conn: psycopg.Connection[dict[str, Any]], row: dict[str, Any]) -> GroupOut:
    n = conn.execute(
        "SELECT count(*) AS n FROM group_items WHERE group_id = %s", (row["id"],)
    ).fetchone()
    return GroupOut(
        id=row["id"],
        name=row["name"],
        grade=row["grade"],
        color=row["color"],
        focus_skills=list(row["focus_skills"]),
        working_on=list(row["focus_skills"]),
        schedule_label=row["schedule_label"],
        readers=row["readers"],
        readers_few=row["readers_few"],
        supports=supports_of(conn, row["id"]),
        skills=skills_of(conn, row["id"]),
        item_count=int(n["n"]) if n else 0,
        created_at=_iso(row["created_at"]),
        updated_at=_iso(row["updated_at"]),
    )


def items_of(
    conn: psycopg.Connection[dict[str, Any]], gid: int, owner: str
) -> list[dict[str, Any]]:
    """Group items with their titles (and, for plans, the skill), newest first."""
    return conn.execute(
        """SELECT gi.id, gi.item_type, gi.item_id, gi.used_on, gi.outcome, gi.note,
                  COALESCE(p.title, s.title, a.title, '(removed)') AS title,
                  p.skill AS plan_skill, p.template_id AS template_id
           FROM group_items gi
           LEFT JOIN lesson_plans p
             ON gi.item_type = 'lesson_plan' AND p.id = gi.item_id AND p.owner = %s
           LEFT JOIN saved_items s
             ON gi.item_type IN ('story', 'answer') AND s.id = gi.item_id AND s.owner = %s
           LEFT JOIN activities a
             ON gi.item_type = 'activity' AND a.id = gi.item_id AND a.owner = %s
           WHERE gi.group_id = %s
           ORDER BY gi.used_on DESC, gi.id DESC""",
        (owner, owner, owner, gid),
    ).fetchall()


def _item_out(r: dict[str, Any]) -> ItemOut:
    return ItemOut(
        id=r["id"],
        item_type=r["item_type"],
        item_id=r["item_id"],
        title=r["title"],
        used_on=_iso(r["used_on"]),
        outcome=r["outcome"],
        note=r["note"],
    )


def add_group_item(
    conn: psycopg.Connection[dict[str, Any]],
    gid: int,
    item_type: str,
    item_id: int,
    *,
    used_on: date | None = None,
    outcome: str | None = None,
    note: str | None = None,
) -> int:
    row = conn.execute(
        """INSERT INTO group_items (group_id, item_type, item_id, used_on, outcome, note)
           VALUES (%s, %s, %s, COALESCE(%s, current_date), %s, %s)
           ON CONFLICT (group_id, item_type, item_id) DO UPDATE SET group_id = EXCLUDED.group_id
           RETURNING id""",
        (gid, item_type, item_id, used_on, outcome, note),
    ).fetchone()
    if row is None:
        raise RuntimeError("the database returned no row")
    return int(row["id"])


# ------------------------------------------------------------------ the rule-based "next"
def _day(d: Any) -> str:
    return f"{d:%b} {d.day}"


def suggest_next(grade: str, skills: list[SkillOut], items: list[dict[str, Any]]) -> NextSuggestion:
    """Next topic in the grade's order that is not taught, plus up to two review items that
    worked. Plain rules, no model."""
    status = {s.skill_key: s.status for s in skills}
    topics = grade_topics(grade)
    nxt = next((t for t in topics if status.get(t.id) != "taught"), None)
    review: list[ReviewItem] = []
    seen: set[str] = set()
    for r in items:
        if r["outcome"] != "worked" or len(review) == 2:
            continue
        key = str(r["plan_skill"] or r["title"]).lower()
        if key in seen or (nxt and key == nxt.name.lower()):
            continue
        seen.add(key)
        review.append(
            ReviewItem(
                item_type=r["item_type"],
                item_id=r["item_id"],
                title=r["title"],
                used_on=_iso(r["used_on"]),
            )
        )
    if nxt is None:
        reason = f"This group has covered every typical grade {grade} topic."
    else:
        reason = f"Next in the typical grade {grade} order is {nxt.name.lower()}."
    if review:
        dates = {x["item_id"]: x["used_on"] for x in items}
        first = review[0]
        reason = reason[:-1] + f", and {first.title} worked on {_day(dates[first.item_id])}."
    return NextSuggestion(topic=nxt, review=review, reason=reason)


# ------------------------------------------------------------------ routes
@router.get("/grades/{grade}/topics", response_model=GradeTopics)
def topics_for_grade(grade: Grade, user: User) -> GradeTopics:
    data = _topics_file()
    return GradeTopics(
        grade=grade,
        label=data["label"],
        note="Typical topics, not the state standards. They will be checked against the "
        "Mississippi standards file.",
        topics=grade_topics(grade),
    )


@route("get", "/groups", response_model=list[GroupOut])
def list_groups(user: User, conn: Conn, grade: Grade | None = None) -> list[GroupOut]:
    rows = conn.execute(
        "SELECT * FROM groups WHERE owner = %s AND (%s::text IS NULL OR grade = %s) "
        "ORDER BY updated_at DESC, id DESC",
        (user, grade, grade),
    ).fetchall()
    return [_group_out(conn, r) for r in rows]


@route("post", "/groups", response_model=GroupOut, status_code=201)
def create_group(body: GroupIn, user: User, conn: Conn, red: Red) -> GroupOut:
    c = _clean_group(body, red)
    n = conn.execute("SELECT count(*) AS n FROM groups WHERE owner = %s", (user,)).fetchone()
    if n and int(n["n"]) >= MAX_GROUPS:
        raise HTTPException(422, f"You can keep up to {MAX_GROUPS} classes. Remove one first.")
    row = conn.execute(
        "INSERT INTO groups (owner, name, grade, color, focus_skills, schedule_label, readers, "
        "readers_few) VALUES (%s, %s, %s, %s, %s, %s, %s, %s) RETURNING *",
        (user, c.name, body.grade, body.color, c.skills, c.schedule, c.readers, c.readers_few),
    ).fetchone()
    if row is None:
        raise RuntimeError("the database returned no row")
    _store_supports(conn, row["id"], c.supports)
    conn.commit()
    return _group_out(conn, row)


@dataclass
class CleanClass:
    name: str
    skills: list[str]
    schedule: str | None
    readers: int | None
    readers_few: bool
    supports: list[tuple[str, int | None, bool]]


def _clean_group(body: GroupIn, red: Redactor) -> CleanClass:
    """Name-check every free-text field and apply the support-count rule (never store 1 or 2)."""
    try:
        name = clean_text(red, body.name, limit=60)
        if not name:
            raise BadInput("Please give the class a name.")
        schedule = clean_text(red, body.schedule_label, limit=40) or None
        supports: list[tuple[str, int | None, bool]] = []
        for sp in body.supports:
            label = clean_text(red, sp.label, limit=40)
            if label:
                count, few = band(sp.count)
                supports.append((label, count, few))
        readers, readers_few = band(body.readers)
        return CleanClass(
            name, clean_list(red, body.focus_skills), schedule, readers, readers_few, supports
        )
    except BadInput as exc:
        raise HTTPException(422, str(exc)) from exc


def _store_supports(
    conn: psycopg.Connection[dict[str, Any]], gid: int, supports: list[tuple[str, int | None, bool]]
) -> None:
    conn.execute("DELETE FROM group_supports WHERE group_id = %s", (gid,))
    for i, (label, count, few) in enumerate(supports):
        conn.execute(
            "INSERT INTO group_supports (group_id, label, count, few, position) "
            "VALUES (%s, %s, %s, %s, %s)",
            (gid, label, count, few, i),
        )


@route("get", "/groups/{gid}", response_model=GroupDetail)
def get_group(gid: int, user: User, conn: Conn) -> GroupDetail:
    row = _own(conn, gid, user)
    base = _group_out(conn, row)
    items = [_item_out(r) for r in items_of(conn, gid, user)]
    return GroupDetail(**base.model_dump(), items=items)


@route("put", "/groups/{gid}", response_model=GroupOut)
def update_group(gid: int, body: GroupIn, user: User, conn: Conn, red: Red) -> GroupOut:
    _own(conn, gid, user)
    c = _clean_group(body, red)
    row = conn.execute(
        "UPDATE groups SET name = %s, grade = %s, color = %s, focus_skills = %s, "
        "schedule_label = %s, readers = %s, readers_few = %s, updated_at = now() "
        "WHERE id = %s AND owner = %s RETURNING *",
        (c.name, body.grade, body.color, c.skills, c.schedule, c.readers, c.readers_few, gid, user),
    ).fetchone()
    if row is None:
        raise RuntimeError("the database returned no row")
    _store_supports(conn, gid, c.supports)
    conn.commit()
    return _group_out(conn, row)


@route("delete", "/groups/{gid}", status_code=204)
def delete_group(gid: int, user: User, conn: Conn) -> Response:
    _own(conn, gid, user)
    conn.execute("DELETE FROM groups WHERE id = %s AND owner = %s", (gid, user))
    conn.commit()
    return Response(status_code=204)


def _owns_item(
    conn: psycopg.Connection[dict[str, Any]], owner: str, item_type: str, item_id: int
) -> bool:
    table = {"lesson_plan": "lesson_plans", "activity": "activities"}.get(item_type, "saved_items")
    sql = f"SELECT 1 FROM {table} WHERE id = %s AND owner = %s"  # noqa: S608 (fixed table names)
    if item_type in ("story", "answer"):
        sql += " AND kind = %s"
        return conn.execute(sql, (item_id, owner, item_type)).fetchone() is not None
    return conn.execute(sql, (item_id, owner)).fetchone() is not None


def _note(red: Redactor, note: str | None) -> str | None:
    try:
        return clean_text(red, note, limit=200) or None
    except BadInput as exc:
        raise HTTPException(422, str(exc)) from exc


@route("post", "/groups/{gid}/items", response_model=ItemOut, status_code=201)
def add_item(gid: int, body: ItemIn, user: User, conn: Conn, red: Red) -> ItemOut:
    _own(conn, gid, user)
    note = _note(red, body.note)
    if not _owns_item(conn, user, body.item_type, body.item_id):
        raise HTTPException(404, "I could not find that item.")
    iid = add_group_item(
        conn,
        gid,
        body.item_type,
        body.item_id,
        used_on=body.used_on,
        outcome=body.outcome,
        note=note,
    )
    conn.execute("UPDATE groups SET updated_at = now() WHERE id = %s", (gid,))
    conn.commit()
    return _item_out(next(r for r in items_of(conn, gid, user) if r["id"] == iid))


@route("put", "/groups/{gid}/items/{item_id}", response_model=ItemOut)
def update_item(
    gid: int, item_id: int, body: ItemUpdate, user: User, conn: Conn, red: Red
) -> ItemOut:
    _own(conn, gid, user)
    note = _note(red, body.note)
    row = conn.execute(
        "UPDATE group_items SET outcome = %s, note = %s WHERE id = %s AND group_id = %s "
        "RETURNING id",
        (body.outcome, note, item_id, gid),
    ).fetchone()
    if row is None:
        raise HTTPException(404, "I could not find that item.")
    conn.execute("UPDATE groups SET updated_at = now() WHERE id = %s", (gid,))
    conn.commit()
    return _item_out(next(r for r in items_of(conn, gid, user) if r["id"] == item_id))


@route("put", "/groups/{gid}/skills", response_model=list[SkillOut])
def put_skills(gid: int, body: SkillsUpdate, user: User, conn: Conn, red: Red) -> list[SkillOut]:
    _own(conn, gid, user)
    try:
        keys = [clean_text(red, s.skill_key, limit=40) for s in body.skills]
    except BadInput as exc:
        raise HTTPException(422, str(exc)) from exc
    if any(not k for k in keys) or len(set(keys)) != len(keys):
        raise HTTPException(422, "Each skill needs a different, non-empty name.")
    conn.execute("SELECT id FROM groups WHERE id = %s FOR UPDATE", (gid,))
    conn.execute("DELETE FROM group_skills WHERE group_id = %s", (gid,))
    for k, s in zip(keys, body.skills, strict=True):
        conn.execute(
            "INSERT INTO group_skills (group_id, skill_key, status) VALUES (%s, %s, %s)",
            (gid, k, s.status),
        )
    conn.execute("UPDATE groups SET updated_at = now() WHERE id = %s", (gid,))
    conn.commit()
    return skills_of(conn, gid)


@route("get", "/groups/{gid}/next", response_model=NextSuggestion)
def next_lesson(gid: int, user: User, conn: Conn) -> NextSuggestion:
    row = _own(conn, gid, user)
    return suggest_next(row["grade"], skills_of(conn, gid), items_of(conn, gid, user))


# ------------------------------------------------------------------ stories and answers
def sounds_for_group(conn: psycopg.Connection[dict[str, Any]], gid: int) -> list[str]:
    """Sounds a group has taught or is working on: graphemes of those topics, plus any skill key
    that is itself a sound (like "ee"). Grades 1 to 3 start from the basic single letters (vowel
    teams alone cannot build a word). At most 40, in topic order."""
    grade = conn.execute("SELECT grade FROM groups WHERE id = %s", (gid,)).fetchone()
    by_id = {t.id: t for t in grade_topics(grade["grade"])} if grade else {}
    out: list[str] = list(BASIC_LETTERS) if grade and grade["grade"] != "K" else []
    for sk in skills_of(conn, gid):
        if sk.status == "not_yet":
            continue
        topic = by_id.get(sk.skill_key)
        found = topic.graphemes if topic else [sk.skill_key.lower()]
        for g in found:
            if g in out or not f._GRAPHEME.match(g):
                continue
            try:
                DecodabilityChecker([g], [])
            except UnknownGrapheme:
                continue
            out.append(g)
    return out[:40]


class SavedIn(BaseModel):
    kind: Literal["story", "answer"]
    title: str = Field(min_length=1, max_length=120)
    payload: dict[str, Any]
    grade: Grade | None = None  # for the grade filter in My learning


class SavedOut(BaseModel):
    id: int
    kind: Literal["story", "answer"]
    title: str
    payload: dict[str, Any]
    created_at: str


def save_item(
    conn: psycopg.Connection[dict[str, Any]],
    owner: str,
    kind: str,
    title: str,
    payload: Any,
    grade: str | None = None,
) -> int:
    row = conn.execute(
        "INSERT INTO saved_items (owner, kind, title, payload, grade) "
        "VALUES (%s, %s, %s, %s::jsonb, %s) RETURNING id",
        (owner, kind, title[:120], json.dumps(payload), grade),
    ).fetchone()
    if row is None:
        raise RuntimeError("the database returned no row")
    return int(row["id"])


def _sources_match_library(conn: psycopg.Connection[dict[str, Any]], sources: list[Any]) -> bool:
    """A saved answer or story may only show passages that really are in the library, word for
    word. Nothing a client invents can be saved as 'research'."""
    ids = [s.passage_id for s in sources]
    rows = conn.execute(
        "SELECT passage_id, text FROM passages WHERE passage_id = ANY(%s)", (ids,)
    ).fetchall()
    real = {r["passage_id"]: r["text"] for r in rows}
    return all(real.get(s.passage_id) == s.passage_text for s in sources)


def fill_source_urls(conn: psycopg.Connection[dict[str, Any]], sources: Any) -> None:
    """Answers and plans saved before sources carried a link get it filled in from the library."""
    if not isinstance(sources, list):
        return
    missing = [
        s for s in sources if isinstance(s, dict) and not s.get("url") and s.get("passage_id")
    ]
    if not missing:
        return
    rows = conn.execute(
        "SELECT p.passage_id, s.url FROM passages p JOIN sources s USING (source_id) "
        "WHERE p.passage_id = ANY(%s)",
        ([s["passage_id"] for s in missing],),
    ).fetchall()
    urls = {r["passage_id"]: r["url"] for r in rows}
    for s in missing:
        s["url"] = urls.get(s["passage_id"])


@router.post("/saved-items", response_model=SavedOut, status_code=201)
def create_saved(body: SavedIn, user: User, conn: Conn, red: Red) -> SavedOut:
    try:
        title = clean_text(red, body.title, limit=120)
        if not title:
            raise BadInput("Please give it a title.")
        model: Any = (f.Story if body.kind == "story" else AnswerResponse).model_validate(
            body.payload
        )
    except BadInput as exc:
        raise HTTPException(422, str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(422, "Please check what you entered and try again.") from exc
    if not _sources_match_library(conn, model.sources):
        raise HTTPException(422, "Those sources do not match my library, so I can't save them.")
    sid = save_item(conn, user, body.kind, title, model.model_dump(), body.grade)
    conn.commit()
    return get_saved(sid, user, conn)


@router.get("/saved-items/{sid}", response_model=SavedOut)
def get_saved(sid: int, user: User, conn: Conn) -> SavedOut:
    row = conn.execute(
        "SELECT * FROM saved_items WHERE id = %s AND owner = %s", (sid, user)
    ).fetchone()
    if row is None:
        raise HTTPException(404, "I could not find that item.")
    payload = row["payload"]
    if isinstance(payload, dict):
        fill_source_urls(conn, payload.get("sources"))
    return SavedOut(
        id=row["id"],
        kind=row["kind"],
        title=row["title"],
        payload=payload,
        created_at=_iso(row["created_at"]),
    )
