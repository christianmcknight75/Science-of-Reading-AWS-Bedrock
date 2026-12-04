"""Validate custom teaching copy without using it as a second research channel."""

from __future__ import annotations

import re
import unicodedata
from typing import Any

ACTIVITY_LIMIT = 700
SECTION_LIMIT = 1500
# An uploaded heading contains at most five activities, each with its time prefix.
TIMED_SECTION_LIMIT = 5 * (ACTIVITY_LIMIT + len("90 min | ") + 1)
VERIFY_ACTION = "Check that research statements match the verified citations."

_RESEARCH_COPY = re.compile(
    r"\b(?:research(?:ers?)?|citations?|claims?|quoted\s+from|"
    r"according\s+to|et\s+al\.?|doi\s*:|pmid\s*:|"
    r"(?:the\s+)?(?:national\s+reading\s+panel|IES\s+practice\s+guide)|"
    r"(?:the\s+)?(?:authors?|report|article|paper|study|review)\s+"
    r"(?:say|states?|found|shows?|suggests?|recommends?|concludes?)|"
    r"(?:the|a|an|multiple|previous)\s+stud(?:y|ies)|"
    r"studies\s+(?:have|show|suggest|find|report)|"
    r"evidence\s+(?:shows|suggests|indicates|supports|demonstrates)|"
    r"findings?\s+(?:show|suggest|indicate|support|demonstrate)|"
    r"(?:systematic\s+review|meta[ -]analysis)|"
    r"(?:statistically\s+significant|effect\s+size)|"
    r"(?:scores|fluency|achievement|accuracy|learning outcomes)\s+"
    r"(?:increased|improved|doubled|tripled)|"
    r"(?:proven|evidence[ -]based|research[ -]based)|"
    r"(?:published|reported)\s+(?:in|by)|"
    r"(?:source|reference|passage|footnote|figure)\s*(?:#\s*)?\d+)\b|"
    r"\[(?:\^?\d+|[^\]]+\]\()[^\]]*\]?|"
    r"\((?:[^()]*\b)?(?:19|20)\d{2}[a-z]?(?:[,;][^()]*)?\)|"
    r"\(\s*\d{1,3}\s*\)|https?://|\bwww\.|^\s*>",
    re.I,
)
_DIRECT_QUOTE = re.compile(
    r'["\u201c\u201d]([^"\u201c\u201d]+)["\u201c\u201d]|'
    r"(?<!\w)['\u2018]([^'\u2019]+)['\u2019](?!\w)"
)
_SPEECH = re.compile(
    r"\b(?:say(?:\s+this)?|ask(?:\s+(?:learners|students|the class))?|"
    r"tell\s+(?:learners|students|the class)|model)\s*[:,]?\s*$",
    re.I,
)


def _normalized(text: str) -> str:
    return "".join(
        c for c in unicodedata.normalize("NFKC", text) if unicodedata.category(c) != "Cf"
    )


def _words(text: str) -> str:
    return " ".join(re.findall(r"\w+", _normalized(text).casefold()))


def _has_research_copy(line: str, claim_texts: set[str]) -> bool:
    probe = _normalized(line)
    if _RESEARCH_COPY.search(probe) or re.search(r"[\u2070\u00b9\u00b2\u00b3\u2074-\u2079]", line):
        return True
    words = f" {_words(probe)} "
    if any(f" {claim} " in words for claim in claim_texts):
        return True
    for match in _DIRECT_QUOTE.finditer(probe):
        quote = match.group(1) or match.group(2)
        if len(quote.split()) > 4 and not _SPEECH.search(probe[: match.start()]):
            return True
    return False


def claim_phrases(texts: list[str]) -> set[str]:
    """Compare copied language from both kept and rejected drafts without case or punctuation."""
    return {phrase for text in texts if len((phrase := _words(text)).split()) >= 4}


def teaching_text(
    value: Any, limit: int, claim_texts: set[str], *, complete_activity: bool = False
) -> str:
    """Reject overlong input; neutralize research-bearing lines without cutting instruction."""
    if not isinstance(value, str) or len(value) > limit:
        return ""
    lines = [" ".join(line.split()) for line in value.splitlines() if line.strip()]
    safe = []
    for line in lines:
        if _has_research_copy(line, claim_texts):
            if VERIFY_ACTION not in safe:
                safe.append(VERIFY_ACTION)
        else:
            safe.append(line)
    text = "\n".join(safe)
    directions = [line for line in safe if line != VERIFY_ACTION]
    if len(text) > limit or not directions:
        return ""
    if complete_activity and not re.search(r"(?<!\.)[.!?][\"'\u201d\u2019)\]}]*$", directions[-1]):
        return ""
    return text
