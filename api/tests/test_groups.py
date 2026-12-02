"""Group folders against the local Postgres (skipped if it is not running)."""

from __future__ import annotations

from typing import Any

import pytest
from fastapi.testclient import TestClient

from app.decodable import DecodabilityChecker
from app.groups import _topics_file, grade_topics
from tests.dbfix import Session, db, session  # noqa: F401  (fixtures)

A, B = "teacher-a@school.example", "teacher-b@school.example"
INSERT_STORY = (
    "INSERT INTO saved_items (owner, kind, title, payload) "
    "VALUES (%s, 'story', %s, '{}') RETURNING id"
)


def make(c: TestClient, **kw: Any) -> dict[str, Any]:
    body = {"name": "Vowel team crew", "grade": "2", "color": "sky", "focus_skills": ["ee"], **kw}
    r = c.post("/api/groups", json=body)
    assert r.status_code == 201, r.text
    return dict(r.json())


def test_create_list_update_delete(session: Session) -> None:  # noqa: F811
    c = session.as_(A)
    g = make(c)
    assert g["name"] == "Vowel team crew" and g["grade"] == "2" and g["item_count"] == 0
    make(c, name="Tier 2 group", grade="K", color="coral")
    assert len(c.get("/api/groups").json()) == 2
    assert [x["grade"] for x in c.get("/api/groups?grade=K").json()] == ["K"]
    r = c.put(f"/api/groups/{g['id']}", json={"name": "Blue group", "grade": "3", "color": "navy"})
    assert r.status_code == 200 and r.json()["grade"] == "3" and r.json()["focus_skills"] == []
    assert c.get(f"/api/groups/{g['id']}").json()["items"] == []
    assert c.delete(f"/api/groups/{g['id']}").status_code == 204
    assert c.get(f"/api/groups/{g['id']}").status_code == 404


def test_another_teacher_sees_nothing(session: Session) -> None:  # noqa: F811
    g = make(session.as_(A))
    c = session.as_(B)
    assert c.get("/api/groups").json() == []
    for call in (
        c.get(f"/api/groups/{g['id']}"),
        c.put(f"/api/groups/{g['id']}", json={"name": "x", "grade": "1"}),
        c.delete(f"/api/groups/{g['id']}"),
        c.get(f"/api/groups/{g['id']}/next"),
        c.put(f"/api/groups/{g['id']}/skills", json={"skills": []}),
        c.post(f"/api/groups/{g['id']}/items", json={"item_type": "story", "item_id": 1}),
    ):
        assert call.status_code == 404, call.text
    assert session.as_(A).get(f"/api/groups/{g['id']}").status_code == 200  # still there


def test_names_are_refused_everywhere(session: Session) -> None:  # noqa: F811
    c = session.as_(A)
    bad = c.post("/api/groups", json={"name": "Jamal's group", "grade": "1"})
    assert bad.status_code == 422 and "leave out names" in bad.json()["detail"]
    assert (
        c.post(
            "/api/groups", json={"name": "ok", "grade": "1", "focus_skills": ["Jamal"]}
        ).status_code
        == 422
    )
    g = make(c)
    gid = g["id"]
    assert c.put(f"/api/groups/{gid}", json={"name": "Jamal", "grade": "1"}).status_code == 422
    assert (
        c.put(
            f"/api/groups/{gid}/skills",
            json={"skills": [{"skill_key": "Jamal", "status": "taught"}]},
        ).status_code
        == 422
    )
    assert c.get("/api/groups").json()[0]["name"] == "Vowel team crew"


def test_bad_values_are_plain_422(session: Session) -> None:  # noqa: F811
    c = session.as_(A)
    for body in (
        {"name": "x", "grade": "4"},
        {"name": "x", "grade": "K", "color": "red"},
        {"name": "", "grade": "K"},
    ):
        r = c.post("/api/groups", json=body)
        assert r.status_code == 422 and "check what you entered" in r.json()["detail"]
    assert c.get("/api/grades/4/topics").status_code == 422


def test_skills_items_and_next(session: Session, db: Any) -> None:  # noqa: F811
    c = session.as_(A)
    gid = make(c)["id"]
    first = c.get(f"/api/groups/{gid}/next").json()
    assert first["topic"]["id"] == "vowel-teams-2" and first["review"] == []
    r = c.put(
        f"/api/groups/{gid}/skills",
        json={
            "skills": [
                {"skill_key": "vowel-teams-2", "status": "taught"},
                {"skill_key": "fluency-2", "status": "in_progress"},
            ]
        },
    )
    assert r.status_code == 200 and len(r.json()) == 2
    nxt = c.get(f"/api/groups/{gid}/next").json()
    assert (
        nxt["topic"]["id"] == "r-controlled"
        and "r-controlled" in nxt["reason"].lower().replace(" ", "-")
        or "r-controlled" in nxt["reason"].lower()
    )
    # a saved story that worked becomes a review item (cap: 2)
    ids = []
    for t in ("Story for ee", "Story for ea", "Story for ai"):
        row = db.execute(
            INSERT_STORY,
            (A, t),
        ).fetchone()
        ids.append(row["id"])
        it = c.post(
            f"/api/groups/{gid}/items",
            json={"item_type": "story", "item_id": row["id"], "used_on": "2026-11-24"},
        )
        assert it.status_code == 201, it.text
        item = it.json()
        c.put(
            f"/api/groups/{gid}/items/{item['id']}",
            json={"outcome": "worked", "note": "They loved it"},
        )
    nxt = c.get(f"/api/groups/{gid}/next").json()
    assert len(nxt["review"]) == 2 and "Nov 24" in nxt["reason"]
    detail = c.get(f"/api/groups/{gid}").json()
    assert (
        len(detail["items"]) == 3
        and detail["items"][0]["outcome"] == "worked"
        and detail["item_count"] == 3
    )
    assert (
        c.put(
            f"/api/groups/{gid}/items/{detail['items'][0]['id']}",
            json={"outcome": "worked", "note": "Jamal read it"},
        ).status_code
        == 422
    )
    assert c.put(f"/api/groups/{gid}/items/999999", json={"outcome": "so_so"}).status_code == 404
    assert (
        c.put(
            f"/api/groups/{gid}/items/{detail['items'][0]['id']}", json={"outcome": "great"}
        ).status_code
        == 422
    )
    # another teacher's item cannot be attached
    other = db.execute(
        INSERT_STORY,
        (B, "x"),
    ).fetchone()
    assert (
        c.post(
            f"/api/groups/{gid}/items", json={"item_type": "story", "item_id": other["id"]}
        ).status_code
        == 404
    )


def test_next_when_everything_is_taught(session: Session) -> None:  # noqa: F811
    c = session.as_(A)
    gid = make(c, grade="K")["id"]
    keys = [t.id for t in grade_topics("K")]
    c.put(
        f"/api/groups/{gid}/skills",
        json={"skills": [{"skill_key": k, "status": "taught"} for k in keys]},
    )
    n = c.get(f"/api/groups/{gid}/next").json()
    assert n["topic"] is None and "covered every typical" in n["reason"]


def test_grade_topics_are_labelled_and_decodable_graphemes_are_known(session: Session) -> None:  # noqa: F811
    r = session.as_(A).get("/api/grades/1/topics")
    body = r.json()
    assert (
        body["label"] == "Typical topics"
        and "standards" in body["note"]
        and body["topics"][0]["id"] == "digraphs"
    )
    for grade, topics in _topics_file()["grades"].items():
        assert grade in ("K", "1", "2", "3") and topics
        for t in topics:
            if t.get("graphemes"):
                DecodabilityChecker(t["graphemes"], [])  # raises if a name is unknown


@pytest.mark.parametrize(
    "name",
    [
        "Vowel team crew, grade 2",
        "Tier 2 group",
        "Blue group",
        "Room 4 reading group",
        "Morning Tier 3 group",
    ],
)
def test_real_redactor_accepts_group_names(name: str) -> None:
    from app.privacy import clean_text
    from app.redact import get_redactor

    assert clean_text(get_redactor(), name, limit=60) == name


@pytest.mark.parametrize(
    "name", ["Maria Gonzalez group", "Jamal Carter's group", "Lincoln Elementary readers"]
)
def test_real_redactor_refuses_names(name: str) -> None:
    from app.features import BadInput
    from app.privacy import clean_text
    from app.redact import get_redactor

    with pytest.raises(BadInput):
        clean_text(get_redactor(), name, limit=60)


# ---------------------------------------------------------------- library topics
def test_library_topics_returns_at_most_three(session: Session) -> None:  # noqa: F811
    c = session.as_(A)
    plain = c.get("/api/library/topics").json()
    assert [t["id"] for t in plain] == ["phonemic-awareness", "phonics", "blending"]
    ranked = c.get("/api/library/topics", params={"q": "how do I teach fluency"}).json()
    assert len(ranked) == 3 and all(t["ask"].endswith("?") for t in ranked)


def test_library_topics_are_ranked_by_meaning() -> None:
    from app.embedding import get_query_embedder
    from app.library import rank

    top = rank(get_query_embedder(), "kids who speak Spanish at home learning to read")
    assert top[0].id == "english-learners"


def test_every_library_topic_really_finds_passages() -> None:
    import psycopg
    from psycopg.rows import dict_row

    from app import retrieval
    from app.config import Settings
    from app.embedding import get_query_embedder
    from app.library import _topics

    s = Settings()
    try:
        conn = psycopg.connect(s.database_url, row_factory=dict_row)
    except psycopg.OperationalError:
        pytest.skip("local Postgres not running")
    with conn:
        if not conn.execute("SELECT 1 FROM retrievable_passages LIMIT 1").fetchone():
            pytest.skip("no corpus loaded")
        emb = get_query_embedder()
        for t in _topics():
            found = retrieval.search(
                conn,
                t["ask"],
                emb.embed_query(t["ask"]),
                min_similarity=s.min_similarity,
                top_k=3,
                recent_years=s.recent_years,
            )
            assert found, f"library topic {t['id']} finds no passages"
