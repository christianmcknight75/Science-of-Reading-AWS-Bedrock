"""POST /api/lesson-plans/check-mine ("Check what I wrote").

The teacher pastes their own plan. It is name-checked (a likely name is a 422) and redacted, then:
- the Domain I checklist runs on it in plain code (same rules as a drafted plan), and
- sentences that make a research claim are looked up in the library and checked by the same
  verifier as every answer. We never say a teacher's sentence is "right": we show what the library
  says on the topic, with its source, or say we found nothing.
Nothing here rates the teacher. The pasted text is not stored.
"""

from __future__ import annotations

import re
from typing import Annotated, Any

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field

from . import features as f
from . import lesson_templates as lt
from .activity_log import record
from .config import Settings, get_settings
from .engine import Engine
from .features_api import Eng
from .groups import Conn, User
from .plan_check import _EARLY, CheckResult, check_plan
from .privacy import clean_text
from .qa import guard
from .schemas import DISCLAIMER, ResearchClaim, SourceOut

router = APIRouter(prefix="/api")
Cfg = Annotated[Settings, Depends(get_settings)]
MAX_CLAIMS = 3
_CLAIM_CUE = re.compile(
    r"\b(research|studies|study|evidence|according to|has been shown|have been shown|"
    r"proven|science of reading|experts? (say|agree))\b",
    re.I,
)
_STANDARD = re.compile(r"\b[A-Z]{1,3}\.\d(?:\.\d+)?[a-z]?\b")
_ROLE_CUES = {
    "objective": re.compile(r"\b(objective|swbat|tsw|students will be able|students will)\b", re.I),
    "standard": re.compile(r"\bstandards?\b|\b[A-Z]{1,3}\.\d\.\d", re.I),
    "model": re.compile(r"\b(model|i do|think[- ]aloud|demonstrate)", re.I),
    "guided": re.compile(r"\b(guided|we do|together)\b", re.I),
    "independent": re.compile(
        r"\b(independent|you do|on their own|by themselves|partner|partners|pair|pairs)\b", re.I
    ),
    "formative": re.compile(r"\b(formative|exit ticket|check for understanding|assess)", re.I),
}


class MineRequest(BaseModel):
    text: str = Field(min_length=20, max_length=6000)
    grade: str | None = None


class ClaimLook(BaseModel):
    sentence: str
    status: str  # "library_says" or "nothing_found"
    evidence_label: str
    mixed: bool
    research_says: list[ResearchClaim]
    sources: list[SourceOut]
    message: str


class MineResult(BaseModel):
    checklist: CheckResult
    claims: list[ClaimLook]
    claims_note: str
    found: list[str]
    disclaimer: str = DISCLAIMER


def _template(lines: list[str]) -> tuple[lt.Template, dict[str, Any], list[str]]:
    """Put each line under the first role it mentions, as a stand-in template for the checklist."""
    by_role: dict[str, list[str]] = {r: [] for r in _ROLE_CUES}
    for line in lines:
        for role, cue in _ROLE_CUES.items():
            if cue.search(line):
                by_role[role].append(line)
    sections = [
        lt.TemplateSection(id=r, heading=r, help="", type="long_text", role=[r]) for r in by_role
    ]
    sections.append(
        lt.TemplateSection(
            id="early", heading="early", help="", type="long_text", role=["early_finishers"]
        )
    )
    tpl = lt.Template(
        id="mine", name="Your plan", description="", export="simple", sections=sections
    )
    content = {
        "sections": [
            {"id": r, "kind": "suggestion", "text": " ".join(v)} for r, v in by_role.items()
        ]
        + [{"id": "early", "kind": "suggestion", "text": ""}],
        "adaptations": [],
    }
    return tpl, content, [r for r, v in by_role.items() if v]


def claim_sentences(text: str) -> list[str]:
    parts = re.split(r"(?<=[.!?])\s+|\n+", text)
    return [p.strip() for p in parts if _CLAIM_CUE.search(p) and len(p.strip()) >= 20][:MAX_CLAIMS]


def look_up(engine: Engine, sentence: str, grade: str | None) -> ClaimLook:
    g = f.ground(
        engine,
        query=sentence,
        grade=grade,
        instructions=(
            "A teacher wrote the sentence below in their own plan. Report only what the "
            "passages say about its topic. Do not say whether the teacher is right."
        ),
        idea_schema=None,
        meta={},
    )
    if g is None:
        return ClaimLook(
            sentence=sentence,
            status="nothing_found",
            evidence_label="No research found",
            mixed=False,
            research_says=[],
            sources=[],
            message="I did not find research in my library for this, so I can't confirm it.",
        )
    return ClaimLook(
        sentence=sentence,
        status="library_says",
        evidence_label=g.label,
        mixed=g.mixed,
        research_says=g.research,
        sources=g.sources,
        message="This is what my library says about the topic. It is not a verdict on your plan.",
    )


@router.post("/lesson-plans/check-mine", response_model=MineResult)
def check_mine(req: MineRequest, user: User, s: Cfg, conn: Conn, engine: Eng) -> MineResult:
    try:  # line by line, so a name on any line is refused and line breaks survive
        lines = [clean_text(engine.redactor, ln, limit=500) for ln in req.text.splitlines()]
    except f.BadInput as exc:
        raise HTTPException(422, str(exc)) from exc
    lines = [ln for ln in lines if ln]
    tpl, content, found = _template(lines)
    code = next(iter(_STANDARD.findall(" ".join(lines))), None)
    # only lines that talk about early finishers count for that item
    content["sections"][-1]["text"] = " ".join(ln for ln in lines if _EARLY.search(ln))
    checklist = check_plan(tpl, content, code)
    claims: list[ClaimLook] = []
    sentences = claim_sentences("\n".join(lines))
    if not sentences:
        note = "I did not see sentences that claim research, so there was nothing to look up."
    elif not s.qa_enabled:
        note = "Looking up research claims is switched off right now. The checklist still ran."
    else:
        guard(user, s, conn)
        try:
            claims = [look_up(engine, sen, req.grade) for sen in sentences]
        except (f.BadInput, f.FeatureUnavailable) as exc:
            raise HTTPException(503, str(exc)) from exc
        note = f"I looked up {len(claims)} sentence(s) that mention research."
    record(conn, user, "plan", text=" ".join(lines)[:400], how="checked", standard=code)
    conn.commit()
    return MineResult(checklist=checklist, claims=claims, claims_note=note, found=found)
