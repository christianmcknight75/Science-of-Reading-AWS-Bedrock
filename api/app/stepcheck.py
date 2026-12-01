"""Class-idea steps must not contradict the research claims they sit under.

Two layers, both fail closed:
1. A plain-code rule for the best-known case: when the cited research says to discourage guessing
   at words, a step that tells children to guess, use context or picture clues, or ask whether a
   word "sounds right/silly" is dropped (those are the cueing habits that research warns against).
2. The model claim check also gives every step a verdict (`consistent` / `contradicts`); a step
   without a clear `consistent` verdict is dropped.
"""

from __future__ import annotations

import re
from collections.abc import Sequence

from .schemas import Step

_DISCOURAGES_GUESSING = re.compile(
    r"\b(?:guess(?:es|ing)?|context clues?|picture clues?|cueing|first letter)\b", re.I
)
_ADVISES_AGAINST = re.compile(
    r"\b(?:not|never|avoid|discourage|stop|instead of|rather than|without|unhelpful|ineffective|"
    r"poor readers?|need to learn|taught to|sound(?:ing)? (?:them |it |words? )?out|decod\w*|"
    r"segment\w*|blend\w*)\b",
    re.I,
)
_GUESSING_STEP = re.compile(
    r"\bguess(?:es|ing)?\b|\bcontext clues?\b|\bpicture clues?\b"
    r"|\bclues? from the (?:picture|story)"
    r"|\blook(?:ing)? at the (?:picture|pictures|illustration)s?\b"
    r"|\bsounds? (?:silly|funny|right|okay|ok)\b|\bmake(?:s)? sense\b"
    r"|\bskip (?:the|that|it|a) word\b|\bfirst letter\b",
    re.I,
)
_NEGATED = re.compile(
    r"\b(?:don'?t|do not|never|avoid|discourage|instead of|rather than|without|stop|not)\b"
    r"[^.;]{0,40}\b(?:guess|context|picture|silly|sense|skip|first letter)",
    re.I,
)


def research_discourages_guessing(claims: Sequence[str]) -> bool:
    """True when a research claim is about guessing/cueing AND advises against it."""
    return any(_DISCOURAGES_GUESSING.search(c) and _ADVISES_AGAINST.search(c) for c in claims)


def step_conflicts(step_text: str, claims: Sequence[str]) -> bool:
    """Plain-code check: does this step recommend what the claims advise against?"""
    if not research_discourages_guessing(claims):
        return False
    return bool(_GUESSING_STEP.search(step_text)) and not _NEGATED.search(step_text)


def filter_steps(
    steps: Sequence[Step], claims: Sequence[str], verdicts: dict[int, str]
) -> tuple[list[Step], list[dict[str, str]]]:
    """(steps to show, dropped steps with the reason). A step needs a model verdict of
    `consistent` and must pass the plain-code rule."""
    kept: list[Step] = []
    dropped: list[dict[str, str]] = []
    for i, s in enumerate(steps):
        if step_conflicts(s.text, claims):
            dropped.append({"step": s.text, "reason": "contradicts the research (rule)"})
        elif verdicts.get(i) != "consistent":
            dropped.append({"step": s.text, "reason": verdicts.get(i) or "step check unavailable"})
        else:
            kept.append(s)
    return kept, dropped
