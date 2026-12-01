"""Map teacher-uploaded headings onto built-in template sections.

Teacher uploads a .docx; headings are stored in teacher_templates.structure.
When drafting a plan, we:
1. Score the teacher's headings against each built-in template to pick the best base.
2. Map each teacher heading to the closest built-in section (above a threshold).
3. Build sections in the teacher's heading order; unmatched headings become blank entries.

Nothing is dropped: headings with no match appear as blank sections for the teacher to fill.
Each built-in section is matched at most once (greedy, in teacher heading order).
"""

from __future__ import annotations

import re
from difflib import SequenceMatcher
from typing import TYPE_CHECKING

from .lesson_templates import Template, TemplateSection, load_all

if TYPE_CHECKING:
    from .school_templates import Section as TeacherSection

_PUNCT = re.compile(r"[^a-z0-9 ]")
MATCH_THRESHOLD = 0.40


def _norm(heading: str) -> str:
    return _PUNCT.sub(" ", heading.lower()).strip()


def score(a: str, b: str) -> float:
    """Word-level similarity [0, 1] between two headings.

    Uses word tokens rather than characters to avoid false positives from
    shared substrings (e.g. 'audience' and 'guidance' both contain 'ence').
    """
    wa = _norm(a).split()
    wb = _norm(b).split()
    if not wa and not wb:
        return 1.0
    if not wa or not wb:
        return 0.0
    return SequenceMatcher(None, wa, wb).ratio()


def best_match(
    heading: str,
    sections: list[TemplateSection],
    *,
    threshold: float = MATCH_THRESHOLD,
) -> TemplateSection | None:
    """Return the section whose heading best matches, or None if below threshold."""
    best_s: TemplateSection | None = None
    best_score = threshold
    for s in sections:
        sc = score(heading, s.heading)
        if sc > best_score:
            best_s, best_score = s, sc
    return best_s


def pick_base(teacher_headings: list[str]) -> Template:
    """Return the built-in template whose sections best cover the teacher's headings."""
    templates = load_all()
    best_tpl: Template | None = None
    best_avg = -1.0
    for tpl in templates.values():
        # For each teacher heading, find its best match in this template
        total = sum(
            max((score(th, s.heading) for s in tpl.sections), default=0.0)
            for th in teacher_headings
        )
        avg = total / max(len(teacher_headings), 1)
        if avg > best_avg:
            best_tpl, best_avg = tpl, avg
    return best_tpl or templates["bda"]


def map_headings(
    teacher_sections: "list[TeacherSection]",
    builtin: Template,
) -> "list[tuple[TeacherSection, TemplateSection | None]]":
    """Return (teacher_section, best_builtin_match_or_None) for each teacher section.

    Each builtin section is used at most once (first-come greedy match).
    """
    used: set[str] = set()
    result: list[tuple[TeacherSection, TemplateSection | None]] = []
    for ts in teacher_sections:
        candidates = [s for s in builtin.sections if s.id not in used]
        m = best_match(ts.heading, candidates)
        if m is not None:
            used.add(m.id)
        result.append((ts, m))
    return result
