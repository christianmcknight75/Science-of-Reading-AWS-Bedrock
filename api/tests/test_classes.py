"""Classes: the new fields, the support-count rule and the deprecated /api/groups alias."""

from __future__ import annotations

from typing import Any

import pytest

from app.counts import band
from tests.dbfix import Session, db, session  # noqa: F401  (fixtures)

A = "teacher-a@school.example"


@pytest.mark.parametrize(
    ("count", "expected"),
    [(None, (None, False)), (0, (None, False)), (1, (None, True)), (2, (None, True)),
     (3, (3, False)), (18, (18, False))],
)  # fmt: skip
def test_band_never_returns_one_or_two(
    count: int | None, expected: tuple[int | None, bool]
) -> None:
    assert band(count) == expected


def body(**kw: Any) -> dict[str, Any]:
    return {
        "name": "Grade 2 Homeroom",
        "grade": "2",
        "schedule_label": "Reading 9:15-10:30",
        "readers": 18,
        "working_on": ["Vowel teams", "Blending"],
        "supports": [{"label": "English learners", "count": 4}],
        **kw,
    }


def test_class_fields_round_trip(session: Session) -> None:  # noqa: F811
    c = session.as_(A)
    r = c.post("/api/classes", json=body())
    assert r.status_code == 201, r.text
    g = r.json()
    assert g["schedule_label"] == "Reading 9:15-10:30" and g["readers"] == 18
    assert g["working_on"] == g["focus_skills"] == ["Vowel teams", "Blending"]
    assert g["supports"] == [{"label": "English learners", "count": 4, "few": False}]
    again = c.get(f"/api/classes/{g['id']}")
    assert again.status_code == 200 and again.json()["supports"] == g["supports"]


def test_counts_below_three_are_never_stored_or_shown(session: Session, db: Any) -> None:  # noqa: F811
    c = session.as_(A)
    g = c.post(
        "/api/classes",
        json=body(
            readers=2,
            supports=[
                {"label": "One-to-one aide", "count": 1},
                {"label": "Reading well above", "count": 2},
                {"label": "Co-taught"},
                {"label": "English learners", "count": 3},
            ],
        ),
    ).json()
    assert g["readers"] is None and g["readers_few"] is True
    assert [(s["label"], s["count"], s["few"]) for s in g["supports"]] == [
        ("One-to-one aide", None, True),
        ("Reading well above", None, True),
        ("Co-taught", None, False),
        ("English learners", 3, False),
    ]
    stored = db.execute(
        "SELECT count, few FROM group_supports WHERE group_id = %s", (g["id"],)
    ).fetchall()
    assert all(r["count"] is None or r["count"] >= 3 for r in stored)
    assert db.execute("SELECT readers FROM groups WHERE id = %s", (g["id"],)).fetchone() == {
        "readers": None
    }
    # an update goes through the same rule
    g2 = c.put(
        f"/api/classes/{g['id']}", json=body(readers=1, supports=[{"label": "A", "count": 2}])
    )
    assert g2.json()["readers"] is None and g2.json()["supports"][0]["count"] is None


def test_the_database_itself_refuses_a_small_count(session: Session, db: Any) -> None:  # noqa: F811
    import psycopg

    g = session.as_(A).post("/api/classes", json=body()).json()
    with pytest.raises(psycopg.errors.CheckViolation):
        db.execute("UPDATE groups SET readers = 2 WHERE id = %s", (g["id"],))
    db.rollback()


def test_names_are_refused_in_the_new_fields(session: Session) -> None:  # noqa: F811
    c = session.as_(A)
    for bad in (
        body(schedule_label="Jamal Carter's time"),
        body(supports=[{"label": "Jamal Carter needs help", "count": 3}]),
    ):
        r = c.post("/api/classes", json=bad)
        assert r.status_code == 422 and "names" in r.json()["detail"], r.text


def test_old_groups_path_still_works(session: Session) -> None:  # noqa: F811
    c = session.as_(A)
    made = c.post("/api/groups", json={"name": "Old style", "grade": "1"})
    assert made.status_code == 201
    gid = made.json()["id"]
    assert [x["id"] for x in c.get("/api/classes").json()] == [gid]
    assert c.get(f"/api/groups/{gid}/next").status_code == 200


def test_grades_four_and_five_are_hidden(session: Session) -> None:  # noqa: F811
    c = session.as_(A)
    assert c.get("/api/grades").json() == {"enabled": ["K", "1", "2", "3"]}
    assert c.post("/api/classes", json=body(grade="4")).status_code == 422
    assert c.get("/api/grades/5/topics").status_code == 422
