"""Reading behaviors: who it is about, ranked suggestions, honest labels, no names."""

from __future__ import annotations

from typing import Any

import pytest

from app import qa, retrieval
from app.behaviors import catalogue, pick_from_words
from app.fake_llm import LocalFakeLLM
from app.main import app
from tests.dbfix import Session, db, session  # noqa: F401  (fixtures)
from tests.fakes import passage

A = "teacher-a@school.example"


@pytest.fixture(autouse=True)
def _fake_model(monkeypatch: pytest.MonkeyPatch, session: Session) -> None:
    monkeypatch.setattr(retrieval, "search", lambda *a, **k: [passage()])
    app.dependency_overrides[qa.get_llm] = lambda: LocalFakeLLM()


def post(c: Any, **kw: Any) -> Any:
    body = {"about": "one_student", "observed": ["picture_guess"], **kw}
    return c.post("/api/behaviors", json=body)


def test_options_list_the_chips(session: Session) -> None:
    opts = session.as_(A).get("/api/behaviors/options").json()
    assert len(opts) == len(catalogue()) and opts[0]["id"] == "picture_guess"


def test_suggestions_carry_a_label_research_and_follow_ups(session: Session) -> None:
    r = post(session.as_(A), observed=["picture_guess", "ending_dropped"])
    assert r.status_code == 200, r.text
    d = r.json()
    assert d["subject"] == "this student" and len(d["suggestions"]) == 2
    assert [s["rank"] for s in d["suggestions"]] == ["Start here", "Then this"]
    for s in d["suggestions"]:
        assert s["evidence_label"] in {"Very sure", "Fairly sure", "Not sure yet"}
        assert s["research_says"] and s["sources"] and s["evidence_note"]
        assert s["title"] and s["text"] and s["why_likely"]
    assert [x["id"] for x in d["follow_ups"]] == [
        "build_activity", "plan_small_group", "ask_followup", "save"
    ]  # fmt: skip
    assert "not a diagnosis" in d["plainly"] and "decisions for your school team" in d["plainly"]


@pytest.mark.parametrize(
    ("about", "subject"),
    [("small_group", "this small group"), ("whole_class", "the class")],
)
def test_who_it_is_about_changes_the_wording_not_the_research(
    session: Session, about: str, subject: str
) -> None:
    d = post(session.as_(A), about=about).json()
    assert d["about"] == about and d["subject"] == subject
    assert (
        subject in d["suggestions"][0]["why_likely"]
        or "child" not in d["suggestions"][0]["why_likely"]
    )
    assert d["follow_ups"][1]["label"] == (
        "Plan a lesson" if about == "whole_class" else "Plan a small group"
    )


def test_own_words_are_matched_and_names_are_refused(session: Session) -> None:
    c = session.as_(A)
    assert pick_from_words("she keeps guessing from the picture") == ["picture_guess"]
    d = post(c, observed=[], description="keeps guessing from the picture").json()
    assert d["suggestions"][0]["behavior_id"] == "picture_guess"
    bad = post(c, observed=[], description="Jamal guesses from the picture")
    assert bad.status_code == 422 and "names" in bad.json()["detail"]
    assert post(c, observed=[], description="xyz").status_code == 422  # nothing matched


def test_unknown_picks_are_refused_and_nothing_personal_is_logged(
    session: Session, db: Any
) -> None:
    c = session.as_(A)
    assert post(c, observed=["nope"]).status_code == 422
    assert post(c, about="a boy").status_code == 422
    post(c, observed=["went_quiet"], description="shy when called on")
    rows = db.execute(
        "SELECT redacted_question, answer FROM query_log WHERE feature='behaviors'"
    ).fetchall()
    assert rows and all("shy" not in str(r) for r in rows)


def test_stuck_also_says_who_it_is_about(session: Session) -> None:
    r = session.as_(A).post(
        "/api/stuck",
        json={"about": "small_group", "pairs": [{"word": "jumped", "said": "jump"}]},
    )
    assert r.status_code == 200 and r.json()["about"] == "small_group"
