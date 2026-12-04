"""Your activity: counts by week, topics, standards, and privacy (only the teacher sees it)."""

from __future__ import annotations

from datetime import UTC, datetime
from typing import Any

from fastapi.testclient import TestClient

from app.activity_log import AREAS, classify
from app.main import app
from tests.dbfix import Session, db, session  # noqa: F401  (fixtures)

A, B = "teacher-a@school.example", "teacher-b@school.example"


def seed(
    conn: Any,
    owner: str,
    kind: str,
    day: str,
    *,
    topics: list[str] | None = None,
    areas: list[str] | None = None,
    how: str | None = None,
    standard: str | None = None,
) -> None:
    conn.execute(
        "INSERT INTO activity_events (owner, kind, how, topics, areas, standard_code, created_at) "
        "VALUES (%s,%s,%s,%s,%s,%s,%s)",
        (owner, kind, how, topics or [], areas or [], standard, f"{day}T10:00:00+00:00"),
    )


def test_classify_picks_topics_and_areas() -> None:
    topics, areas = classify("How do I plan a vowel team lesson with blending?")
    assert "Vowel teams" in topics and "Blending and decoding" in topics and areas == ["Phonics"]
    assert classify("What is the capital of France") == ([], [])


def test_weekly_counts_topics_standards_and_gaps(session: Session, db: Any) -> None:  # noqa: F811
    for d in ("2026-11-03", "2026-11-04", "2026-11-12", "2026-11-12", "2026-11-26"):
        seed(db, A, "question", d, topics=["Vowel teams"], areas=["Phonics"])
    seed(db, A, "question", "2026-10-15")
    seed(db, A, "plan", "2026-11-10", how="checked", standard="RF.2.3b", areas=["Phonics"])
    seed(db, A, "plan", "2026-11-11", how="drafted", standard="RF.2.3b")
    seed(db, A, "activity", "2026-11-20", how="presented", areas=["Fluency"])
    seed(db, B, "question", "2026-11-03", topics=["Comprehension"])
    d = session.as_(A).get("/api/me/activity?month=2026-11").json()
    assert d["label"] == "November 2026" and d["previous_month"] == "2026-10"
    q = d["questions"]
    assert q["total"] == 5 and q["previous_total"] == 1
    assert sum(w["count"] for w in q["weeks"]) == 5
    assert [w["label"] for w in q["weeks"]][:3] == ["Nov 1", "Nov 2–8", "Nov 9–15"]
    assert q["summary"].startswith("5 questions asked this month. By week:")
    assert d["plans"]["total"] == 1  # only saved/drafted plans; check-mine is noted separately
    assert "1 time" in d["plans"]["note"]  # check-mine count is shown as a note
    assert d["activities"]["total"] == 1
    assert d["top_topics"] == [{"label": "Vowel teams", "count": 5}]
    assert d["standards"] == [{"code": "RF.2.3b", "plans": 1}]  # only drafted plan's standard
    assert d["nothing_yet"] == ["Vocabulary", "Comprehension"]
    assert set(d["nothing_yet"]) <= set(AREAS)


def test_a_bad_or_future_month_is_refused(session: Session) -> None:  # noqa: F811
    c = session.as_(A)
    assert c.get("/api/me/activity?month=nope").status_code == 422
    future = f"{datetime.now(UTC).year + 1}-01"
    assert c.get(f"/api/me/activity?month={future}").status_code == 422


def test_ask_and_plan_are_counted_without_storing_the_text(session: Session, db: Any) -> None:  # noqa: F811
    c = session.as_(A)
    r = c.post("/api/ask", json={"question": "How do I teach blending to my class?"})
    assert r.status_code == 200
    row = db.execute("SELECT * FROM activity_events WHERE owner = %s", (A,)).fetchone()
    assert row["kind"] == "question" and "Blending and decoding" in row["topics"]
    assert "blending" not in str({k: v for k, v in row.items() if k != "topics"}).lower()


def test_nobody_else_can_read_it_not_even_an_admin(session: Session, db: Any) -> None:  # noqa: F811
    seed(db, A, "question", datetime.now(UTC).strftime("%Y-%m-%d"), topics=["Secret topic"])
    assert session.as_(A).get("/api/me/activity").json()["questions"]["total"] == 1
    # the dev auth mode makes everyone an admin: an admin is still just "another account" here
    admin = session.as_("admin@district.example")
    mine = admin.get("/api/me/activity").json()
    assert mine["questions"]["total"] == 0 and mine["top_topics"] == []
    assert session.as_(B).get("/api/me/activity").json()["questions"]["total"] == 0


def test_no_admin_route_returns_a_teachers_activity(session: Session, db: Any) -> None:  # noqa: F811
    seed(db, A, "question", datetime.now(UTC).strftime("%Y-%m-%d"), topics=["Secret topic"],
         standard=None)  # fmt: skip
    admin: TestClient = session.as_("admin@district.example")
    paths = [p for p in app.openapi()["paths"] if p.startswith(("/admin", "/api/admin"))]
    assert paths, "expected admin routes"
    for path in paths:
        if "{" in path:
            continue
        r = admin.get(path)
        assert "Secret topic" not in r.text and "activity_events" not in r.text
    import inspect

    import app.accounts as accounts_module
    import app.admin as admin_module

    for mod in (admin_module, accounts_module):
        assert "activity_events" not in inspect.getsource(mod)
