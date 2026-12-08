"""Norms gate (OPEN_QUESTIONS 33).

A second retrieval signal for questions that ask for a specific norm, benchmark, cut score, or
quantitative target ("how many words per minute", "what rate", "what benchmark").  Retrieval
similarity alone cannot block these because the passages it finds are genuinely relevant — they
just don't contain the specific number the teacher is asking about.

If `is_norm_question` returns True and no retrieved passage contains an explicit number in a
norm-like context, the engine returns no_research instead of answering from general text.

Design principles:
- Only blocks questions that ask for a *specific quantitative target*.  "How do I build
  fluency?" is not a norm question; "How many words per minute should a third grader read?" is.
- Does not change evidence-label rules (project rule, docs/PROJECT_RULES.md).
- Off by default in tests (NORMS_GATE_ENABLED=false); on by default in production.
"""

from __future__ import annotations

import re

from .schemas import Passage

# Questions that ask for a specific numeric target.
_NORM_Q = re.compile(
    r"\b("
    r"how many words? per minute|words? per minute|wcpm|oral reading fluency"
    r"|how many words? (should|can|does|do|must|will|ought)|"
    r"words? (should|can|does|do|must) \w+ read"
    r"|what (is|are) the (norm|benchmark|target|cut.?score|expected rate|goal)"
    r"|benchmark(s?)\b|cut.?score|fluency (goal|target|norm|rate|standard)"
    r"|norms? for (grade|first|second|third|kindergarten|k-)"
    r"|how (fast|many|much|long|often) should \w+ (read|be reading)"
    r")\b",
    re.I,
)

# A passage "states a number" if it has at least one integer >= 10 and <= 500 within a
# sentence that also has a norm-like term.  This range covers WPM (40-200), WCPM, and
# percentile/score benchmarks (10-99) while excluding stray dates (2024) and big counts.
_HAS_NUMBER = re.compile(r"\b([1-9]\d{1,2})\b")
_NORM_CONTEXT = re.compile(
    r"\b("
    r"words? per minute|wcpm|per minute"
    r"|benchmark|cut.?score|fluency goal|fluency target|grade.level|grade \d"
    r"|should read|expected|by (the )?(end of )?(grade|year)"
    r"|typical|average|most \w+ graders?"
    r")\b",
    re.I,
)


def is_norm_question(question: str) -> bool:
    """True when the question asks for a specific quantitative reading target or norm."""
    return bool(_NORM_Q.search(question))


def passage_has_norm_number(text: str) -> bool:
    """True when the passage contains a number (10-500) in a norm-like sentence.

    Splits on sentences to check number + context in the same sentence.
    """
    for sentence in re.split(r"(?<=[.!?])\s+", text):
        if _HAS_NUMBER.search(sentence) and _NORM_CONTEXT.search(sentence):
            return True
    return False


def passages_satisfy_norms_gate(passages: list[Passage]) -> bool:
    """True when at least one retrieved passage contains an explicit norm number."""
    return any(passage_has_norm_number(p.text) for p in passages)
