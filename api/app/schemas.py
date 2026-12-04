"""Shared types for the Q&A engine."""

from __future__ import annotations

from dataclasses import dataclass, field
from typing import Literal

from pydantic import BaseModel, Field

DISCLAIMER = (
    "Reading Helper gives research-based ideas. It doesn't evaluate teachers or students, "
    "and it never stores student names or work."
)
OFFER = (
    "I can help with research on phonemic awareness, phonics and decoding, fluency, vocabulary, "
    "comprehension, and supporting struggling readers in kindergarten through 3rd grade."
)


@dataclass(frozen=True)
class Passage:
    passage_id: str
    source_id: str
    source_title: str
    source_type: str
    evidence_role: str
    evidence_rating: str | None
    year: int | None
    section: str | None
    page_label: str | None
    page_end_label: str | None
    text: str
    similarity: float = 0.0
    randomized: bool | None = None
    sample_size: int | None = None
    has_comparison_group: bool | None = None
    # CC BY-NC-ND sources (decision 2026-11-29): usable only as an exact quotation with credit.
    quote_only: bool = False
    attribution: str | None = None
    source_url: str | None = None
    # "research" (the library) or "your_training" (the teacher's own uploaded material).
    kind: str = "research"
    training_title: str | None = None
    file_name: str | None = None


YOUR_TRAINING = "your_training"


@dataclass(frozen=True)
class Claim:
    text: str
    passage_ids: list[str]
    quote: str
    quote_only: bool = False  # text is the passage's exact words in quotation marks + attribution


@dataclass(frozen=True)
class Step:
    text: str
    minutes: int


@dataclass
class Draft:
    """What the model returned, validated but not yet verified."""

    answerable: bool
    claims: list[Claim] = field(default_factory=list)
    steps: list[Step] = field(default_factory=list)


class AskRequest(BaseModel):
    question: str = Field(min_length=1, max_length=1000)
    grade: Literal["K", "1", "2", "3"] | None = None


class ResearchClaim(BaseModel):
    text: str
    citations: list[int]
    quote_only: bool = False  # text is an exact quotation, shown in quotation marks with credit
    from_training: bool = False  # rests only on the teacher's own training files, not research


class SourceOut(BaseModel):
    n: int
    passage_id: str
    title: str
    year: int | None
    source_type: str
    section: str | None
    page: str | None
    passage_text: str
    quote: str | None = None
    quote_only: bool = False  # CC BY-NC-ND: only ever shown as an exact quotation
    attribution: str | None = None
    url: str | None = None  # the original publication (DOI or official publisher page)
    kind: Literal["research", "your_training"] = "research"
    training_title: str | None = None  # kind=your_training: which of her trainings
    file_name: str | None = None  # kind=your_training: which file


class StepOut(BaseModel):
    text: str
    minutes: int


class WatchOut(BaseModel):
    myth: str
    correction: str
    citations: list[int]


class AnswerResponse(BaseModel):
    kind: Literal["answer", "no_research", "insufficient", "out_of_scope", "unavailable"]
    question: str = ""  # the question with names removed: the only text the page may show or keep
    evidence_label: str
    mixed: bool = False
    short_answer: str = ""
    research_says: list[ResearchClaim] = []
    idea_for_class: list[StepOut] = []
    watch_out: WatchOut | None = None
    sources: list[SourceOut] = []
    message: str = ""  # honest explanation for every non-answer
    offer: str = ""  # what we can help with
    disclaimer: str = DISCLAIMER
    content_last_updated: str | None = None
    query_id: int | None = None
