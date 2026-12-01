"""Fixes from the browser review: redacted question shown, short quote credit, class steps that
contradict the research are dropped, practice articles carry no evidence weight, plan search."""

from __future__ import annotations

from typing import Any

import pytest

from app.evidence import CitedPassage, evidence_result
from app.plans import plan_query
from app.schemas import AskRequest
from app.stepcheck import step_conflicts
from app.verifier import short_credit
from tests.fakes import FakeLLM, passage
from tests.test_engine import QUOTE, make

GUESS_CLAIM = "Students who guess words from the first letter should be taught to sound them out."
GUESS_TEXT = (
    "Students who guess words from the first letter should be taught to sound them out. "
    "Guessing from context or pictures is a habit of poor readers."
)
GUESS_QUOTE = "Students who guess words from the first letter should be taught to sound them out"


def answer_with(steps: list[str]) -> dict[str, Any]:
    return {
        "answerable": True,
        "claims": [{"text": GUESS_CLAIM, "passage_ids": ["src_0011_p001"], "quote": GUESS_QUOTE}],
        "steps": [{"text": t, "minutes": 5} for t in steps],
    }


def ask_guessing(
    monkeypatch: pytest.MonkeyPatch, steps: list[str], step_verdicts: Any = "consistent"
) -> list[str]:
    engine, _ = make(
        monkeypatch,
        [passage(text=GUESS_TEXT)],
        FakeLLM(answer_with(steps), step_verdicts=step_verdicts),
    )
    r = engine.ask(AskRequest(question="How do I help a second grader who guesses words?"))
    assert r.kind == "answer"
    return [s.text for s in r.idea_for_class]


# ---- 1. the page only ever gets the redacted question ------------------------------------------
def test_the_response_carries_only_the_redacted_question(monkeypatch: pytest.MonkeyPatch) -> None:
    engine, conn = make(monkeypatch, [passage()], FakeLLM(None))
    r = engine.ask(AskRequest(question="Jamal in my class can't blend sounds"))
    assert r.question == "[PERSON] in my class can't blend sounds"
    assert "Jamal" not in r.model_dump_json()


# ---- 5. short credit for quote-only sources -----------------------------------------------------
@pytest.mark.parametrize(
    ("attribution", "year", "expected"),
    [
        (
            "Hiebert, E. H. (2024). Enhancing Opportunities. The Reading Teacher, 77(6). "
            "https://doi.org/10.1002/trtr.2303. Licensed under CC BY-NC-ND.",
            2024,
            "Hiebert, 2024",
        ),
        (
            "Pennell, A. E., Jordan, R. L. P., Nash, K. T., Elson, K., & Trathen, W. (2024). A "
            "Healthy Diet. The Reading Teacher, 77(5).",
            2024,
            "Pennell et al., 2024",
        ),
        ("Smith, J. & Lee, K. (2020). Title. Journal.", 2020, "Smith & Lee, 2020"),
        ("Murphy Odo, D. (2024). The use of decodable texts. Literacy.", 2024, "Murphy Odo, 2024"),
        ("Smith (2024), Literacy, CC BY-NC-ND 4.0.", 2024, "Smith, 2024"),
    ],
)
def test_short_credit_is_author_and_year(attribution: str, year: int, expected: str) -> None:
    assert short_credit(passage(attribution=attribution, year=year)) == expected


def test_short_credit_falls_back_to_the_title() -> None:
    assert short_credit(passage(attribution=None, year=2021, source_title="A Title")) == (
        "A Title, 2021"
    )


# ---- 7. class steps that contradict the research are dropped -------------------------------------
def test_steps_that_tell_children_to_guess_are_dropped_when_research_says_not_to(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    shown = ask_guessing(
        monkeypatch,
        [
            "Have children look at the picture and guess the word from context.",
            "Ask: does that sound silly? Then try another word that makes sense.",
            "Cover the word, then have the child sound it out one sound at a time and blend.",
            "Don't let children guess from the first letter; point to each letter and sound it.",
        ],
    )
    assert shown == [
        "Cover the word, then have the child sound it out one sound at a time and blend.",
        "Don't let children guess from the first letter; point to each letter and sound it.",
    ]


def test_a_step_the_model_check_calls_contradicting_is_dropped(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    shown = ask_guessing(
        monkeypatch,
        ["Sound out the word.", "Memorize the whole word."],
        ["consistent", "contradicts"],
    )
    assert shown == ["Sound out the word."]


def test_a_step_without_a_verdict_is_dropped_fail_closed(monkeypatch: pytest.MonkeyPatch) -> None:
    assert ask_guessing(monkeypatch, ["Sound out the word."], step_verdicts=None) == []


def test_the_rule_does_nothing_when_the_research_does_not_discourage_guessing() -> None:
    claims = ["Blending helps children read words."]
    assert not step_conflicts("Have children guess the word from the picture.", claims)
    assert step_conflicts("Have children guess the word from the picture.", [GUESS_CLAIM])


def test_dropped_steps_are_logged_with_a_reason_but_not_shown(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    engine, conn = make(
        monkeypatch,
        [passage(text=GUESS_TEXT)],
        FakeLLM(answer_with(["Guess from the picture.", "Sound it out."])),
    )
    r = engine.ask(AskRequest(question="How do I help a second grader who guesses words?"))
    assert [s.text for s in r.idea_for_class] == ["Sound it out."]
    assert "Guess from the picture" not in r.model_dump_json()


# ---- 5b. practice articles carry no evidence weight (label rules unchanged) ----------------------
def test_a_practice_article_never_raises_the_label() -> None:
    c = CitedPassage("src_0096", "practice_article", "primary", year=2024)
    assert evidence_result([c]).label == "Not sure yet"
    assert evidence_result([c, CitedPassage("src_0083", "practice_article", "primary")]).label == (
        "Not sure yet"
    )
    study = CitedPassage("src_9", "study", "primary", year=2024, randomized=True)
    assert evidence_result([c, study]).label == "Fairly sure"  # same as the study alone


# ---- 2. lesson planner searches like Q&A -----------------------------------------------------
def test_plan_query_is_a_plain_teacher_question() -> None:
    assert plan_query("sh digraph", "1") == "How do I teach sh digraph to first graders?"
    assert plan_query("blending", "K") == "How do I teach blending to kindergartners?"
    assert "modeling and practice" not in plan_query("vowel teams", "2")


def test_quote_constant_is_still_used() -> None:
    assert QUOTE  # keeps the shared import honest
