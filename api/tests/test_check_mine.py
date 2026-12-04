"""Check what I wrote: name check, the Domain I checklist, and looked-up research claims."""

from __future__ import annotations

from typing import Any

import pytest

from app import qa, retrieval
from app.fake_llm import LocalFakeLLM
from app.main import app
from tests.dbfix import Session, db, session  # noqa: F401  (fixtures)
from tests.fakes import passage


@pytest.fixture(autouse=True)
def _fake_model(monkeypatch: pytest.MonkeyPatch, session: Session) -> None:
    """One retrieved passage and the local stand-in model, whatever LLM_MODE says."""
    monkeypatch.setattr(retrieval, "search", lambda *a, **k: [passage()])
    app.dependency_overrides[qa.get_llm] = lambda: LocalFakeLLM()


A = "teacher-a@school.example"
GOOD = """Objective: Students will read 8 of 10 vowel team words with 80% accuracy.
Standard: RF.2.3b
I do: I model reading rain and tray with a think-aloud.
We do: Guided practice sorting words together.
You do: Independent practice, partners read the story.
Formative: Listen during the sort and note who hesitates.
Early finishers write three more ai words.
"""
THIN = "Today we will read some words together and talk about them for a while in class."


def test_a_good_plan_passes_the_basics(session: Session) -> None:
    r = session.as_(A).post("/api/lesson-plans/check-mine", json={"text": GOOD})
    assert r.status_code == 200, r.text
    items = {i["id"]: i["status"] for i in r.json()["checklist"]["items"]}
    assert items == {
        "objective": "pass", "standard": "pass", "release": "pass",
        "formative": "pass", "early_finishers": "pass",
    }  # fmt: skip
    assert "does not rate you" in r.json()["checklist"]["note"]


def test_a_thin_plan_gets_fixes_not_a_grade(session: Session) -> None:
    r = session.as_(A).post("/api/lesson-plans/check-mine", json={"text": THIN})
    items = {i["id"]: i for i in r.json()["checklist"]["items"]}
    assert items["objective"]["status"] == "missing" and items["standard"]["status"] == "missing"
    assert (
        items["release"]["status"] in {"warning", "missing"}
        and items["early_finishers"]["status"] == "missing"
    )
    assert all(i["fix"] for i in items.values())
    assert "score" not in r.text.lower() and "grade:" not in r.text.lower()


def test_a_name_is_refused_and_nothing_is_stored(session: Session, db: Any) -> None:
    r = session.as_(A).post(
        "/api/lesson-plans/check-mine", json={"text": GOOD + "Jamal needs extra time."}
    )
    assert r.status_code == 422 and "names" in r.json()["detail"]
    assert db.execute(
        "SELECT count(*) AS n FROM activity_events WHERE owner = %s", (A,)
    ).fetchone() == {"n": 0}


def test_research_sentences_are_looked_up_and_labelled_honestly(session: Session) -> None:
    text = GOOD + "Research shows that blending sounds into words helps children read.\n"
    r = session.as_(A).post("/api/lesson-plans/check-mine", json={"text": text})
    assert r.status_code == 200, r.text
    claims = r.json()["claims"]
    assert len(claims) == 1 and claims[0]["sentence"].startswith("Research shows")
    assert claims[0]["status"] == "library_says"
    if True:
        assert claims[0]["sources"] and claims[0]["research_says"]
        assert all(c["citations"] for c in claims[0]["research_says"])
        assert "not a verdict" in claims[0]["message"]


def test_a_check_is_counted_as_checked(session: Session, db: Any) -> None:
    session.as_(A).post("/api/lesson-plans/check-mine", json={"text": GOOD})
    row = db.execute("SELECT kind, how FROM activity_events WHERE owner = %s", (A,)).fetchone()
    assert row == {"kind": "plan", "how": "checked"}


def test_partner_reading_counts_as_independent_practice(session: Session) -> None:
    plan = """Objective: Students will read 8 of 10 CVC words accurately.
Standard: RF.1.3
I do: I model reading hat and cat.
We do: We sort words together as a group.
Partners read a decodable book.
Formative: Listen to each pair read two words aloud.
Early finishers write one sentence using a word from the sort.
"""
    r = session.as_(A).post("/api/lesson-plans/check-mine", json={"text": plan})
    assert r.status_code == 200, r.text
    items = {i["id"]: i["status"] for i in r.json()["checklist"]["items"]}
    assert items.get("release") == "pass", f"Expected release=pass, got {items}"


def test_three_cueing_language_is_flagged(session: Session) -> None:
    plan = """Objective: Students will read 8 of 10 words accurately.
Standard: RF.1.3
I do: Model sounding out the word.
We do: We read together and use the picture clue when stuck.
You do: Try the word and use the picture clue if you need help.
Formative: Listen to each student read.
Early finishers read the next page.
"""
    r = session.as_(A).post("/api/lesson-plans/check-mine", json={"text": plan})
    assert r.status_code == 200, r.text
    ids = [i["id"] for i in r.json()["checklist"]["items"]]
    assert "three_cueing" in ids, f"Expected three_cueing item, got {ids}"
    item = next(i for i in r.json()["checklist"]["items"] if i["id"] == "three_cueing")
    assert item["status"] == "warning"
