"""Class activities: words checked in code, board answers worked out by the checker, privacy."""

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


A, B = "teacher-a@school.example", "teacher-b@school.example"


def make_class(c: Any, grade: str = "2") -> int:
    r = c.post("/api/classes", json={"name": "Grade 2 Homeroom", "grade": grade})
    assert r.status_code == 201, r.text
    return int(r.json()["id"])


def body(cid: int, **kw: Any) -> dict[str, Any]:
    return {"class_id": cid, "working_on": "Short vowels a and i", "kind": "whole_class",
            "minutes": 10, **kw}  # fmt: skip


def test_an_activity_comes_back_complete_and_every_word_passes(session: Session) -> None:
    c = session.as_(A)
    r = c.post("/api/activities", json=body(make_class(c)))
    assert r.status_code == 201, r.text
    a = r.json()
    assert a["kind_label"] == "Whole-class game" and a["minutes"] == 10
    assert a["how_it_runs"] and a["say_this"] and a["you_will_need"]
    assert set(a["make_it_work"]) == {"finishing_early", "english_learners", "cant_move_around"}
    assert "ship" not in a["words_to_call"]  # sh was not taught, so the checker dropped it
    assert len(a["words_to_call"]) >= 4 and a["all_checked"] is True
    assert all(ch["status"] == "decodable" for ch in a["checks"])
    assert [ch["word"] for ch in a["checks"]] == a["words_to_call"]
    assert a["why_this_works"]["citations"] and a["sources"] and a["research_says"]
    assert "our idea" in a["why_this_works"]["note"]


def test_board_answers_come_from_the_checker(session: Session) -> None:
    c = session.as_(A)
    a = c.post("/api/activities", json=body(make_class(c))).json()
    b = a["board"]
    assert b["walls"] == ["a", "i"] and len(b["items"]) >= 4
    for item in b["items"]:
        want = "a" if "a" in item["word"] else "i"
        assert item["answer"] == want  # cat -> a, pin -> i
        assert item["word"] in a["words_to_call"]


def test_the_activity_joins_the_class_history_and_can_be_fetched(session: Session) -> None:
    c = session.as_(A)
    cid = make_class(c)
    a = c.post("/api/activities", json=body(cid)).json()
    items = c.get(f"/api/classes/{cid}").json()["items"]
    assert [(i["item_type"], i["item_id"], i["title"]) for i in items] == [
        ("activity", a["id"], a["title"])
    ]
    assert c.get(f"/api/activities/{a['id']}").json()["words_to_call"] == a["words_to_call"]
    assert [x["id"] for x in c.get(f"/api/activities?class_id={cid}").json()] == [a["id"]]
    c.put(f"/api/classes/{cid}/items/{items[0]['id']}", json={"outcome": "worked"})
    assert c.delete(f"/api/activities/{a['id']}").status_code == 204
    assert c.get(f"/api/classes/{cid}").json()["items"] == []


def test_activities_are_private(session: Session) -> None:
    a = session.as_(A).post("/api/activities", json=body(make_class(session.as_(A)))).json()
    cb = session.as_(B)
    assert cb.get(f"/api/activities/{a['id']}").status_code == 404
    assert cb.delete(f"/api/activities/{a['id']}").status_code == 404
    assert cb.post(f"/api/activities/{a['id']}/presented").status_code == 404
    assert cb.get("/api/activities").json() == []
    assert cb.post("/api/activities", json=body(a["class_id"])).status_code == 404  # not B's class


def test_names_are_refused_in_every_text_field(session: Session) -> None:
    c = session.as_(A)
    cid = make_class(c)
    for bad in (body(cid, working_on="Jamal's sounds"), body(cid, note="Jamal is wiggly")):
        r = c.post("/api/activities", json=bad)
        assert r.status_code == 422 and "names" in r.json()["detail"]


def test_rhyme_topic_is_accepted_when_privacy_filter_misidentifies_it(session: Session) -> None:
    from tests.fakes import NameRedactor

    class FalsePositiveRedactor(NameRedactor):
        def redact(self, text: str) -> str:
            return "[ORGANIZATION]" if text.casefold() == "rhyme" else super().redact(text)

    app.dependency_overrides[qa.get_redact] = lambda: FalsePositiveRedactor()
    c = session.as_(A)
    cid = make_class(c)
    response = c.post("/api/activities", json=body(cid, working_on="Rhyme", note="Tier 2 group"))
    assert response.status_code == 201, response.text
    assert response.json()["working_on"] == "Rhyme"
    response = c.post("/api/activities", json=body(cid, working_on="Rhyme", note="Jamal is wiggly"))
    assert response.status_code == 422


def test_bad_kinds_and_minutes_are_refused(session: Session) -> None:
    c = session.as_(A)
    cid = make_class(c)
    assert c.post("/api/activities", json=body(cid, kind="lecture")).status_code == 422
    assert c.post("/api/activities", json=body(cid, minutes=7)).status_code == 422


def test_running_and_presenting_are_counted_once_each(session: Session, db: Any) -> None:
    c = session.as_(A)
    a = c.post("/api/activities", json=body(make_class(c))).json()
    assert c.post(f"/api/activities/{a['id']}/presented").status_code == 204
    rows = db.execute(
        "SELECT how FROM activity_events WHERE owner = %s AND kind = 'activity'", (A,)
    ).fetchall()
    assert rows == [{"how": "presented"}]
    month = c.get("/api/me/activity").json()["activities"]
    assert month["total"] == 1 and "1 of the 1 were put on the class board" in month["note"]


def test_a_kindergarten_class_with_no_taught_sounds_is_told_what_to_do(session: Session) -> None:
    c = session.as_(A)
    r = c.post("/api/activities", json=body(make_class(c, grade="K")))
    assert r.status_code == 422 and "taught" in r.json()["detail"]
