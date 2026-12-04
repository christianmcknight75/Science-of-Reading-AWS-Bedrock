"""Class activities: POST /api/activities builds a game or routine for one of the teacher's classes.

The research goes through the same verifier as every answer. Everything else the model writes is
an idea (our suggestion). The words are checked in plain code against the sounds the class has
been taught (the decodability checker); a word that fails is dropped. On the class board each
word's answer is worked out by that same code, never taken from the model.
"""

from __future__ import annotations

import json
from typing import Any, Literal

from fastapi import APIRouter, HTTPException, Response
from pydantic import BaseModel, Field

from . import features as f
from .activity_log import record
from .features import (
    _GRAPHEME,
    _WORD,
    FeatureUnavailable,
    WordCheckOut,
    _str_list,
    _text,
    make_checker,
    word_check_out,
)
from .features_api import Cfg, Eng
from .groups import Conn, User, _iso, _own, add_group_item, sounds_for_group
from .privacy import clean_text
from .qa import guard
from .schemas import DISCLAIMER, ResearchClaim, SourceOut

router = APIRouter(prefix="/api/activities")
Kind = Literal["whole_class", "partner", "moving", "print", "story"]
KIND_LABEL: dict[str, str] = {
    "whole_class": "Whole-class game",
    "partner": "Partner work",
    "moving": "Up and moving",
    "print": "Print and go",
    "story": "Decodable story",
}
MIN_WORDS = 4
NOT_ENOUGH = (
    "I could not build an activity whose words all pass the sound check for this class. "
    "Mark what the class has been taught, then try again."
)


class ActivityRequest(BaseModel):
    class_id: int
    working_on: str = Field(min_length=1, max_length=80)
    kind: Kind
    minutes: Literal[5, 10, 15, 20] = 10
    note: str | None = Field(default=None, max_length=120)  # "anything to work around?"
    variant: int = Field(default=0, ge=0, le=9)  # "try another version"


class MakeItWork(BaseModel):
    finishing_early: str
    english_learners: str
    cant_move_around: str


class WhyThisWorks(BaseModel):
    text: str
    citations: list[int]
    note: str = "The game itself is our idea, not a research finding."


class BoardItem(BaseModel):
    word: str
    answer: str  # worked out by the decodability checker, not by the model


class Board(BaseModel):
    walls: list[str]  # the two choices for a sort ([] when the game is not a sort)
    items: list[BoardItem]


class ActivityOut(BaseModel):
    id: int | None = None
    class_id: int
    class_name: str
    grade: str
    title: str
    kind: Kind
    kind_label: str
    minutes: int
    working_on: str
    summary: str
    how_it_runs: list[str]
    say_this: list[str]
    words_to_call: list[str]
    checks: list[WordCheckOut]
    all_checked: bool
    you_will_need: str
    make_it_work: MakeItWork
    why_this_works: WhyThisWorks
    evidence_label: str
    mixed: bool
    research_says: list[ResearchClaim]
    sources: list[SourceOut]
    board: Board
    tags: list[str]
    disclaimer: str = DISCLAIMER
    content_last_updated: str | None = None
    query_id: int | None = None
    created_at: str | None = None


_IDEA: dict[str, Any] = {
    "type": "object",
    "properties": {
        "title": {"type": "string"},
        "summary": {"type": "string"},
        "how_it_runs": {"type": "array", "maxItems": 6, "items": {"type": "string"}},
        "say_this": {"type": "array", "maxItems": 3, "items": {"type": "string"}},
        "words": {"type": "array", "maxItems": 16, "items": {"type": "string"}},
        "walls": {"type": "array", "maxItems": 2, "items": {"type": "string"}},
        "you_will_need": {"type": "string"},
        "make_it_work": {
            "type": "object",
            "properties": {
                "finishing_early": {"type": "string"},
                "english_learners": {"type": "string"},
                "cant_move_around": {"type": "string"},
            },
        },
    },
    "required": ["title", "how_it_runs", "words"],
}


def build_board(words: list[str], checker: Any, walls_in: list[str]) -> Board:
    """Each word's answer comes from the checker's grapheme split. In a sort, a word is kept only
    if exactly one of the two walls is one of its graphemes."""
    walls = [w.lower() for w in walls_in if _GRAPHEME.match(w.lower())]
    if len(set(walls)) == 2:
        items = []
        for w in words:
            hits = [x for x in walls if x in checker.check(w).graphemes]
            if len(hits) == 1:
                items.append(BoardItem(word=w, answer=hits[0]))
        if len(items) >= MIN_WORDS:
            return Board(walls=walls, items=items)
    return Board(
        walls=[],
        items=[BoardItem(word=w, answer=" · ".join(checker.check(w).graphemes)) for w in words],
    )


def clean_idea(idea: dict[str, Any], checker: Any) -> dict[str, Any]:
    words: list[str] = []
    for w in _str_list(idea.get("words"), 16, 20):
        if _WORD.match(w) and w.lower() not in words and checker.check(w).decodable:
            words.append(w.lower())
    words = words[:12]
    mi = idea.get("make_it_work")
    mi = mi if isinstance(mi, dict) else {}
    return {
        "title": _text(idea.get("title"), 60),
        "summary": _text(idea.get("summary"), 300),
        "how_it_runs": _str_list(idea.get("how_it_runs"), 6, 220),
        "say_this": _str_list(idea.get("say_this"), 3, 260),
        "words": words,
        "walls": _str_list(idea.get("walls"), 2, 6),
        "you_will_need": _text(idea.get("you_will_need"), 160),
        "make_it_work": {
            "finishing_early": _text(mi.get("finishing_early"), 200)
            or "Let them call the next word themselves.",
            "english_learners": _text(mi.get("english_learners"), 200)
            or "Show a picture with each word before calling it.",
            "cant_move_around": _text(mi.get("cant_move_around"), 200)
            or "Hands up or hands on the desk instead of walking.",
        },
    }


def build_activity(engine: Any, owner: str, req: ActivityRequest) -> ActivityOut:
    started = engine.clock()
    conn, red = engine.conn, engine.redactor
    grp = _own(conn, req.class_id, owner)
    try:
        # spaCy can misidentify the predefined topic "Rhyme" as an organization.
        # Exempt only this exact topic; all other free text still receives the privacy check.
        topic = " ".join(req.working_on.split())
        working_on = topic if topic.casefold() == "rhyme" else clean_text(red, topic, limit=80)
        note = clean_text(red, req.note, limit=120)
        if not working_on:
            raise f.BadInput("Please say what the class is working on.")
        sounds = sounds_for_group(conn, req.class_id)
        if not sounds:
            raise f.BadInput(NOT_ENOUGH)
        checker = make_checker(sounds, [])  # no heart words: every word must be decodable
    except f.BadInput as exc:
        raise HTTPException(422, str(exc)) from exc
    kind_label = KIND_LABEL[req.kind]
    meta: dict[str, Any] = {"kind": req.kind, "minutes": req.minutes, "sounds": sounds}
    query = f"{working_on} {kind_label.lower()} early reading phonics practice activity"
    g = f.ground(
        engine,
        query=query,
        grade=grp["grade"],
        instructions=(
            f"Build a {kind_label.lower()} of about {req.minutes} minutes for a grade "
            f"{grp['grade']} class working on '{working_on}'. Return idea.title, a two-sentence "
            "summary, how_it_runs (3 to 5 short steps), say_this (a short script the teacher "
            "reads), words (up to 12 real words spelled only with these taught sounds: "
            + ", ".join(sounds)
            + "), walls (two spellings to sort between, only when the game is a sort), "
            "you_will_need, and make_it_work (finishing_early, english_learners, "
            "cant_move_around). "
            + (f"The teacher also said: {note}. " if note else "")
            + f"Version {req.variant + 1}. Never mention a student."
        ),
        idea_schema=_IDEA,
        meta=meta,
    )
    cleaned = clean_idea(g.idea, checker) if g else {}
    if g is None or not cleaned.get("how_it_runs") or len(cleaned["words"]) < MIN_WORDS:
        f._finish(
            engine, "activity", query, g.ids if g else [], "unsupported",
            "No research found", started, {**meta, "outcome": "unsupported"},
        )  # fmt: skip
        raise FeatureUnavailable(NOT_ENOUGH if g else "I could not find research to build this on.")
    words = cleaned["words"]
    checks = [word_check_out(checker.check(w)) for w in words]
    first = g.research[0]
    qid, updated = f._finish(
        engine, "activity", query, g.ids, cleaned["title"] or kind_label, g.label,
        started, meta,
    )  # fmt: skip
    out = ActivityOut(
        class_id=req.class_id,
        class_name=grp["name"],
        grade=grp["grade"],
        title=cleaned["title"] or f"{working_on}: {kind_label.lower()}",
        kind=req.kind,
        kind_label=kind_label,
        minutes=req.minutes,
        working_on=working_on,
        summary=cleaned["summary"],
        how_it_runs=cleaned["how_it_runs"],
        say_this=cleaned["say_this"],
        words_to_call=words,
        checks=checks,
        all_checked=all(c.decodable for c in checks),
        you_will_need=cleaned["you_will_need"],
        make_it_work=MakeItWork(**cleaned["make_it_work"]),
        why_this_works=WhyThisWorks(text=first.text, citations=first.citations),
        evidence_label=g.label,
        mixed=g.mixed,
        research_says=g.research,
        sources=g.sources,
        board=build_board(words, checker, cleaned["walls"]),
        tags=[kind_label, f"{req.minutes} minutes", f"Grade {grp['grade']}"],
        content_last_updated=updated,
        query_id=qid,
    )
    row = conn.execute(
        "INSERT INTO activities (owner, group_id, title, payload) VALUES (%s, %s, %s, %s::jsonb) "
        "RETURNING id, created_at",
        (owner, req.class_id, out.title[:120], json.dumps(out.model_dump())),
    ).fetchone()
    if row is None:
        raise RuntimeError("the database returned no row")
    out.id, out.created_at = int(row["id"]), _iso(row["created_at"])
    add_group_item(conn, req.class_id, "activity", out.id)
    conn.execute("UPDATE groups SET updated_at = now() WHERE id = %s", (req.class_id,))
    record(conn, owner, "activity", text=working_on, how="drafted", ref_id=out.id)
    conn.commit()
    return out


@router.post("", response_model=ActivityOut, status_code=201)
def build(req: ActivityRequest, user: User, s: Cfg, engine: Eng) -> ActivityOut:
    guard(user, s, engine.conn)
    try:
        return build_activity(engine, user, req)
    except f.FeatureUnavailable as exc:
        raise HTTPException(503, str(exc)) from exc


def _row_out(row: dict[str, Any]) -> ActivityOut:
    out = ActivityOut.model_validate(row["payload"])
    out.id, out.created_at = row["id"], _iso(row["created_at"])
    return out


def _mine(conn: Any, aid: int, owner: str) -> dict[str, Any]:
    row = conn.execute(
        "SELECT * FROM activities WHERE id = %s AND owner = %s", (aid, owner)
    ).fetchone()
    if row is None:
        raise HTTPException(404, "I could not find that activity.")
    return dict(row)


@router.get("", response_model=list[ActivityOut])
def list_mine(user: User, conn: Conn, class_id: int | None = None) -> list[ActivityOut]:
    rows = conn.execute(
        "SELECT * FROM activities WHERE owner = %s AND (%s::bigint IS NULL OR group_id = %s) "
        "ORDER BY id DESC LIMIT 50",
        (user, class_id, class_id),
    ).fetchall()
    return [_row_out(r) for r in rows]


@router.get("/{aid}", response_model=ActivityOut)
def get_one(aid: int, user: User, conn: Conn) -> ActivityOut:
    return _row_out(_mine(conn, aid, user))


@router.post("/{aid}/presented", status_code=204)
def presented(aid: int, user: User, conn: Conn) -> Response:
    """The teacher put it on the class board: counted in "Your activity" (counts only)."""
    _mine(conn, aid, user)
    conn.execute(
        "UPDATE activity_events SET how = 'presented' "
        "WHERE owner = %s AND kind = 'activity' AND ref_id = %s",
        (user, aid),
    )
    conn.commit()
    return Response(status_code=204)


@router.delete("/{aid}", status_code=204)
def delete_one(aid: int, user: User, conn: Conn) -> Response:
    _mine(conn, aid, user)
    conn.execute("DELETE FROM group_items WHERE item_type = 'activity' AND item_id = %s", (aid,))
    conn.execute("DELETE FROM activities WHERE id = %s AND owner = %s", (aid, user))
    conn.commit()
    return Response(status_code=204)
