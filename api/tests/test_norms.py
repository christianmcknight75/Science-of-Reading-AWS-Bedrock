"""Tests for the norms gate (OPEN_QUESTIONS 33)."""

from __future__ import annotations

import pytest

from app.norms import is_norm_question, passage_has_norm_number, passages_satisfy_norms_gate
from app.schemas import Passage


def _passage(text: str) -> Passage:
    return Passage(
        passage_id="test_p01",
        source_id="test_src",
        source_title="Test Source",
        source_type="practice_guide",
        evidence_role="practice_guide",
        evidence_rating=None,
        year=2020,
        section="Test",
        page_label="1",
        page_end_label=None,
        text=text,
        similarity=0.9,
        randomized=False,
        sample_size=None,
        has_comparison_group=False,
        quote_only=False,
        attribution=None,
    )


# --- is_norm_question ---


@pytest.mark.parametrize(
    "question",
    [
        "How many words per minute should a third grader read?",
        "What is the benchmark for first grade oral reading fluency?",
        "How fast should kindergartners be reading by the end of the year?",
        "What WCPM score is expected for second graders?",
        "What is the fluency goal for grade 2?",
        "What is the cut score for reading fluency in first grade?",
        "How many words should a first grader read per minute by spring?",
        "What norms exist for third grade oral reading fluency?",
    ],
)
def test_is_norm_question_matches(question: str) -> None:
    assert is_norm_question(question), f"Expected norm question: {question!r}"


@pytest.mark.parametrize(
    "question",
    [
        "How do I build fluency in first grade?",
        "What does research say about fluency instruction?",
        "How do I teach phonemic awareness in kindergarten?",
        "Should I use decodable texts or leveled readers?",
        "How can I help a student who struggles with decoding?",
        "What is the best way to teach sight words?",
    ],
)
def test_is_norm_question_does_not_match(question: str) -> None:
    assert not is_norm_question(question), f"Should not match: {question!r}"


# --- passage_has_norm_number ---


def test_passage_with_wpm_number_passes() -> None:
    text = (
        "By the end of first grade, students should read about 60 words per minute accurately. "
        "By second grade the benchmark is 90 words per minute."
    )
    assert passage_has_norm_number(text)


def test_passage_with_wcpm_passes() -> None:
    text = "Research suggests a benchmark of 95 wcpm for mid-year second grade."
    assert passage_has_norm_number(text)


def test_passage_without_numbers_fails() -> None:
    text = (
        "Fluency is the ability to read text accurately and at an appropriate rate. "
        "It supports comprehension and is a critical component of skilled reading."
    )
    assert not passage_has_norm_number(text)


def test_passage_with_year_only_fails() -> None:
    # Years (2024) look like numbers but are not norms
    text = "A 2024 study examined fluency instruction in kindergarten classrooms."
    assert not passage_has_norm_number(text)


def test_passage_with_number_no_norm_context_fails() -> None:
    text = "In this study, 48 students participated in the intervention group."
    assert not passage_has_norm_number(text)


# --- passages_satisfy_norms_gate ---


def test_gate_passes_when_passage_has_norm() -> None:
    passages = [
        _passage("General passage about fluency instruction."),
        _passage("By the end of grade 2, students should read 90 words per minute."),
    ]
    assert passages_satisfy_norms_gate(passages)


def test_gate_fails_when_no_passage_has_norm() -> None:
    passages = [
        _passage("Fluency supports comprehension."),
        _passage("Teachers should use repeated reading to build fluency."),
    ]
    assert not passages_satisfy_norms_gate(passages)


def test_gate_passes_with_single_norm_passage() -> None:
    passages = [
        _passage("Grade 1 students should read 60 words per minute by spring."),
    ]
    assert passages_satisfy_norms_gate(passages)


def test_empty_passages_fails() -> None:
    assert not passages_satisfy_norms_gate([])
