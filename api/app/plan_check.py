"""Lesson design checklist: plain rules, no model call.

Checks the plan (never the teacher) against the basics of lesson design from Teacher Growth Rubric
Domain I: a measurable objective, a standard, modeled -> guided -> independent practice, a formative
check, and a plan for early finishers. Each item is pass, warning or missing, with a one-line fix.
"""

from __future__ import annotations

import re
from typing import Any, Literal

from pydantic import BaseModel

from . import lesson_templates as lt
from .schemas import DISCLAIMER

Status = Literal["pass", "warning", "missing"]
NOTE = (
    "This checks the plan against common lesson-design basics. It does not rate you or your "
    "teaching."
)
_CRITERION = re.compile(
    r"\d+\s*%|\b\d+\s*(of|out of|/)\s*\d+|\b(at least|with|by|within)\s+\d+|"
    r"\b(accurate|accurately|correctly|correct)\b|\b(all|most|every|each)\b",
    re.I,
)
_VAGUE = re.compile(r"\b(understand|know|learn|appreciate|be aware|become familiar)\b", re.I)
_CHECK_CUE = re.compile(
    r"\b(check|watch|listen|monitor|observe|exit ticket|dictation|quiz|ask|read aloud|"
    r"note|record|tally|circulate|walk around)\w*",
    re.I,
)
_EARLY = re.compile(
    r"early finish|finish(es|ed)? early|finish(es|ed)? first|extension|extend|fast finish|"
    r"when (they are |students are )?done|challenge|extra|enrich",
    re.I,
)
# Three-cueing / multi-cueing cues to flag: guessing from pictures or first letters is contrary
# to structured literacy (National Reading Panel 2000; Shanahan, 2017).
_THREE_CUE = re.compile(
    r"\b(look at the picture|use the picture|picture clue|use context|use the first letter|"
    r"first letter cue|skip (and|then) come back|guess from|three.cu[ei]|multi.cu[ei]|"
    r"meaning cue|syntax cue|semantic cue|does it make sense.*look|look.*does it make sense|"
    r"msc|msv)\b",
    re.I,
)
THREE_CUE_FIX = (
    "This plan mentions cueing from pictures or context. Research on structured literacy "
    "(e.g., the National Reading Panel) shows that teaching students to decode by sounding out "
    "words is more effective than cueing from pictures, first letters or meaning. Consider "
    "replacing picture or context cues with explicit phonics prompts."
)
STAGES = (
    ("model", "modeling"),
    ("guided", "guided practice"),
    ("independent", "independent practice"),
)


class CheckItem(BaseModel):
    id: str
    label: str
    status: Status
    fix: str


class CheckResult(BaseModel):
    items: list[CheckItem]
    note: str = NOTE
    disclaimer: str = DISCLAIMER


def _text_by_role(tpl: lt.Template, texts: dict[str, str], role: str) -> list[tuple[str, str]]:
    return [(s.id, texts.get(s.id, "").strip()) for s in tpl.sections if role in s.role]


def check_plan(tpl: lt.Template, content: dict[str, Any], standard_code: str | None) -> CheckResult:
    texts = {s["id"]: s["text"] for s in content["sections"] if s["kind"] == "suggestion"}
    items: list[CheckItem] = []

    obj = " ".join(t for _, t in _text_by_role(tpl, texts, "objective"))
    if not obj:
        items.append(
            CheckItem(
                id="objective",
                label="Measurable objective",
                status="missing",
                fix="Add an objective: what students do and how well, like 'read 8 of 10 words'.",
            )
        )
    elif _VAGUE.search(obj) and not _CRITERION.search(obj):
        items.append(
            CheckItem(
                id="objective",
                label="Measurable objective",
                status="warning",
                fix="Swap 'understand' or 'know' for something you can see, and say how well.",
            )
        )
    elif not _CRITERION.search(obj):
        items.append(
            CheckItem(
                id="objective",
                label="Measurable objective",
                status="warning",
                fix="Say how well students should do it, such as 'with 80% accuracy'.",
            )
        )
    else:
        items.append(
            CheckItem(
                id="objective",
                label="Measurable objective",
                status="pass",
                fix="Your objective says what students do and how well.",
            )
        )

    std = " ".join(t for _, t in _text_by_role(tpl, texts, "standard")) or (standard_code or "")
    items.append(
        CheckItem(
            id="standard",
            label="Standard named",
            status="pass" if std.strip() else "missing",
            fix="A standard is named."
            if std.strip()
            else "Add the standard this lesson teaches, such as RF.2.3.",
        )
    )

    present = {}
    for role, _ in STAGES:
        stage = _text_by_role(tpl, texts, role)
        present[role] = bool(stage) and all(t for _, t in stage)
    have = [r for r, ok in present.items() if ok]
    if len(have) == 3:
        items.append(
            CheckItem(
                id="release",
                label="Modeled, then guided, then independent",
                status="pass",
                fix="Practice moves from modeling to guided to independent.",
            )
        )
    else:
        gaps = [name for role, name in STAGES if not present[role]]
        items.append(
            CheckItem(
                id="release",
                label="Modeled, then guided, then independent",
                status="warning" if have else "missing",
                fix="Add "
                + " and ".join(gaps)
                + " so students move from watching to trying to doing.",
            )
        )

    formative = " ".join(t for _, t in _text_by_role(tpl, texts, "formative"))
    if not formative:
        items.append(
            CheckItem(
                id="formative",
                label="A way to check during the lesson",
                status="missing",
                fix="Add how you will check, like listening to each student read 3 words.",
            )
        )
    elif not _CHECK_CUE.search(formative):
        items.append(
            CheckItem(
                id="formative",
                label="A way to check during the lesson",
                status="warning",
                fix="Say what you will watch or listen for, and when.",
            )
        )
    else:
        items.append(
            CheckItem(
                id="formative",
                label="A way to check during the lesson",
                status="pass",
                fix="You have a way to check as you teach.",
            )
        )

    early = " ".join(t for _, t in _text_by_role(tpl, texts, "early_finishers"))
    advanced = any(a["profile"] == "advanced" for a in content.get("adaptations", []))
    mentioned = bool(_EARLY.search(" ".join(texts.values())))
    items.append(
        CheckItem(
            id="early_finishers",
            label="A plan for early finishers",
            status="pass" if (early or advanced or mentioned) else "missing",
            fix="There is a plan for students who finish early."
            if (early or advanced or mentioned)
            else "Add a line for students who finish early, like reading the story to a partner.",
        )
    )

    all_text = " ".join(texts.values())
    if _THREE_CUE.search(all_text):
        items.append(
            CheckItem(
                id="three_cueing",
                label="Three-cueing / multi-cueing strategy",
                status="warning",
                fix=THREE_CUE_FIX,
            )
        )

    return CheckResult(items=items)
