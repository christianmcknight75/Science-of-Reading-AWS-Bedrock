"""Reading behaviors ("What are they doing when they read?"): POST /api/behaviors.

A teacher says who it is about (one student, a small group or the whole class: no names) and picks
what they saw. We return ranked things to try. The research behind each comes from retrieval and
the same verifier as every answer; the title, the idea and the "why this is likely" are our
suggestions. Nothing about the pick is stored: only a count.
"""

from __future__ import annotations

import re
from functools import cache
from pathlib import Path
from typing import Any, Literal

import yaml
from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field

from . import features as f
from .features_api import Cfg, Eng
from .groups import User
from .privacy import clean_text
from .qa import guard
from .schemas import DISCLAIMER, ResearchClaim, SourceOut

router = APIRouter(prefix="/api")
PATH = Path(__file__).resolve().parents[2] / "config" / "behaviors.yaml"
About = Literal["one_student", "small_group", "whole_class"]
SUBJECT = {
    "one_student": "this student",
    "small_group": "this small group",
    "whole_class": "the class",
}
MAX_PICKS = 3
RANK = ["Start here", "Then this", "Worth a try"]
PLAIN = (
    "These are patterns the research links to what you described. They are not a diagnosis, and "
    "not a judgement of any child. Placement, tiers, an IEP, or whether to refer a child are "
    "decisions for your school team, not for this tool."
)
_LABEL_ORDER = {"Very sure": 0, "Fairly sure": 1, "Not sure yet": 2}
_TRY: dict[str, Any] = {
    "type": "object",
    "properties": {
        "try_it": {
            "type": "object",
            "properties": {"text": {"type": "string"}, "minutes": {"type": "integer"}},
            "required": ["text", "minutes"],
        }
    },
    "required": ["try_it"],
}


@cache
def catalogue() -> list[dict[str, Any]]:
    data = yaml.safe_load(PATH.read_text())
    return list(data["behaviors"])


class BehaviorRequest(BaseModel):
    about: About
    observed: list[str] = Field(default=[], max_length=MAX_PICKS)
    description: str | None = Field(default=None, max_length=200)


class FollowUp(BaseModel):
    id: Literal["build_activity", "plan_small_group", "ask_followup", "save"]
    label: str


class Suggestion(BaseModel):
    behavior_id: str
    rank: str  # "Start here" / "Then this" / "Worth a try"
    title: str
    text: str  # our idea
    why_likely: str  # our idea
    evidence_label: str
    mixed: bool
    evidence_note: str
    research_says: list[ResearchClaim]
    sources: list[SourceOut]


class Skipped(BaseModel):
    behavior_id: str
    label: str
    message: str


class BehaviorResult(BaseModel):
    about: About
    subject: str
    suggestions: list[Suggestion]
    skipped: list[Skipped]
    follow_ups: list[FollowUp]
    plainly: str = PLAIN
    disclaimer: str = DISCLAIMER
    content_last_updated: str | None = None


def follow_ups(about: About) -> list[FollowUp]:
    plan = (
        FollowUp(id="plan_small_group", label="Plan a small group")
        if about != "whole_class"
        else FollowUp(id="plan_small_group", label="Plan a lesson")
    )
    return [
        FollowUp(id="build_activity", label="Build an activity for this"),
        plan,
        FollowUp(id="ask_followup", label="Ask a follow-up"),
        FollowUp(id="save", label="Save to My learning"),
    ]


def pick_from_words(text: str) -> list[str]:
    """Match the teacher's own description to the catalogue by its cue words (plain rules)."""
    low = text.lower()
    return [
        b["id"] for b in catalogue() if any(re.search(rf"\b{re.escape(c)}", low) for c in b["cues"])
    ]


def run(engine: Any, req: BehaviorRequest) -> BehaviorResult:
    started = engine.clock()
    by_id = {b["id"]: b for b in catalogue()}
    if any(k not in by_id for k in req.observed):
        raise f.BadInput("Please pick from the things listed.")
    desc = clean_text(engine.redactor, req.description, limit=200)  # a name is a 422
    picks = list(dict.fromkeys([*req.observed, *pick_from_words(desc)]))[:MAX_PICKS]
    if not picks:
        raise f.BadInput(
            "Pick something you saw, or describe it in your own words "
            "(for example: guesses from the picture)."
        )
    subject = SUBJECT[req.about]
    found: list[tuple[int, int, Suggestion]] = []
    skipped: list[Skipped] = []
    meta: dict[str, Any] = {"picks": picks, "about": req.about}  # no text, no names
    ids: list[str] = []
    for order, bid in enumerate(picks):
        b = by_id[bid]
        g = f.ground(
            engine,
            query=b["query"],
            grade=None,
            instructions=(
                f"Give 1 to 2 research claims about teaching a child who shows this: "
                f"'{b['label']}'. This is about {subject}. In `idea.try_it` suggest one short "
                "activity (text, minutes) a teacher could do. Never mention a student."
            ),
            idea_schema=_TRY,
            meta=meta,
        )
        if g is None:
            skipped.append(
                Skipped(
                    behavior_id=bid,
                    label=b["label"],
                    message="I did not find research in my library for this one, so I won't guess.",
                )
            )
            continue
        ids += g.ids
        raw = g.idea.get("try_it")
        text = (
            f._text(raw.get("text"), 300)
            if isinstance(raw, dict) and f._text(raw.get("text"), 300)
            else b["idea"]
        )
        note = f._LABEL_NOTE.get(g.label, "")
        if g.mixed:
            note = "The research on this is mixed. Treat it as a starting point."
        found.append(
            (
                _LABEL_ORDER.get(g.label, 3),
                order,
                Suggestion(
                    behavior_id=bid,
                    rank="",
                    title=b["title"],
                    text=text,
                    why_likely=b["why_likely"].replace("a child", subject),
                    evidence_label=g.label,
                    mixed=g.mixed,
                    evidence_note=note,
                    research_says=g.research,
                    sources=g.sources,
                ),
            )
        )
    found.sort(key=lambda x: (x[0], x[1]))
    suggestions = []
    for i, (_, _, s) in enumerate(found):
        s.rank = RANK[min(i, len(RANK) - 1)]
        suggestions.append(s)
    f._finish(
        engine, "behaviors", "(reading behaviors)", ids, ",".join(picks),
        suggestions[0].evidence_label if suggestions else "No research found",
        started, meta,
    )  # fmt: skip
    if not suggestions:
        raise f.FeatureUnavailable(
            "I did not find research in my library for what you picked, so I won't guess."
        )
    return BehaviorResult(
        about=req.about,
        subject=subject,
        suggestions=suggestions,
        skipped=skipped,
        follow_ups=follow_ups(req.about),
        content_last_updated=engine.last_updated(),
    )


class Option(BaseModel):
    id: str
    label: str
    type: Literal["error", "engagement"] = "error"


@router.get("/behaviors/options", response_model=list[Option])
def behaviors_options(user: User) -> list[Option]:
    """The things teachers report most, for the chips (plus "Other", described in words)."""
    return [Option(id=b["id"], label=b["label"], type=b.get("type", "error")) for b in catalogue()]


@router.post("/behaviors", response_model=BehaviorResult)
def behaviors(req: BehaviorRequest, user: User, s: Cfg, engine: Eng) -> BehaviorResult:
    guard(user, s, engine.conn)
    try:
        return run(engine, req)
    except f.BadInput as exc:
        raise HTTPException(422, str(exc)) from exc
    except f.FeatureUnavailable as exc:
        raise HTTPException(503, str(exc)) from exc
