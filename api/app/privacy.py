"""Free text from teachers (group names, plan fields, notes) goes through the same redaction as
questions. If redaction would change anything, the text looks like it holds a name, a school or
an ID, so it is refused (HTTP 422) and never stored. Groups describe sets of kids, never a child.
"""

from __future__ import annotations

import re

from .features import BadInput
from .redact import Redactor

NAME_MESSAGE = (
    "Please leave out names of children, schools and people. "
    "Describe the group instead, for example 'Tier 2 group'."
)


# The small spaCy model reads "Tier 2" as a person. These everyday school words are neutralised
# before the check (the stored text is unchanged).
_SCHOOL_WORDS = re.compile(r"\b(tier|grade|room|level|group)\s*[k123]\b", re.I)


def clean_text(redactor: Redactor, text: str | None, *, limit: int = 200) -> str:
    """Trimmed text, or BadInput when it looks like it holds a name or other personal detail."""
    value = " ".join((text or "").split())[:limit]
    probe = _SCHOOL_WORDS.sub(lambda m: m.group(1).lower(), value)
    if probe and redactor.redact(probe) != probe:
        raise BadInput(NAME_MESSAGE)
    return value


def clean_list(redactor: Redactor, items: list[str], *, limit: int = 40) -> list[str]:
    return [t for x in items if (t := clean_text(redactor, x, limit=limit))]
