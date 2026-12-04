"""My learning: saved answers with filters, my trainings (private, name-checked), the library."""

from __future__ import annotations

import json
from typing import Any

from app.main import app
from tests.dbfix import Session, db, session  # noqa: F401  (fixtures)

A, B = "teacher-a@school.example", "teacher-b@school.example"


def add_answer(conn: Any, owner: str, title: str, grade: str | None, **payload: Any) -> int:
    row = conn.execute(
        "INSERT INTO saved_items (owner, kind, title, payload, grade) "
        "VALUES (%s, 'answer', %s, %s::jsonb, %s) RETURNING id",
        (owner, title, json.dumps({"short_answer": "Blend daily. More text.", **payload}), grade),
    ).fetchone()
    return int(row["id"])


def test_saved_answers_filter_by_grade_and_topic(session: Session, db: Any) -> None:
    add_answer(db, A, "My kids know letter sounds but can't read words", "2",
               evidence_label="Very sure")  # fmt: skip
    add_answer(db, A, "How long should a small group run?", "1", evidence_label="Not sure yet")
    add_answer(db, A, "Do kindergarteners need letter names first?", "K",
               evidence_label="Fairly sure", watch_out={"myth": "x"})  # fmt: skip
    add_answer(db, B, "Someone else's question about fluency", "2")
    c = session.as_(A)
    d = c.get("/api/saved-items").json()
    assert d["count"] == 3 and d["grades"] == ["1", "2", "K"]
    assert d["items"][0]["summary"] == "Blend daily."
    assert {a["title"] for a in d["items"]} >= {"How long should a small group run?"}
    assert [a["grade"] for a in c.get("/api/saved-items?grade=2").json()["items"]] == ["2"]
    small = c.get("/api/saved-items?topic=Small groups").json()
    assert [a["title"] for a in small["items"]] == ["How long should a small group run?"]
    myth = [a for a in d["items"] if a["myth_flagged"]]
    assert len(myth) == 1 and myth[0]["grade"] == "K"
    assert all("Someone else" not in a["title"] for a in d["items"])


def test_trainings_are_the_teachers_own_list(session: Session) -> None:
    c = session.as_(A)
    r = c.post(
        "/api/me/trainings",
        json={"title": "Science of Reading, Module 1 to 4", "provider_kind": "state",
              "when_label": "Spring 2024"},
    )  # fmt: skip
    assert r.status_code == 201, r.text
    assert r.json()["provider_label"] == "State department of education"
    got = c.get("/api/me/trainings").json()
    assert [t["title"] for t in got["items"]] == ["Science of Reading, Module 1 to 4"]
    assert "never reported to anyone" in got["note"]
    assert session.as_(B).get("/api/me/trainings").json()["items"] == []
    assert session.as_(B).delete(f"/api/me/trainings/{r.json()['id']}").status_code == 404
    c = session.as_(A)  # the test client is shared: switch back
    assert c.delete(f"/api/me/trainings/{r.json()['id']}").status_code == 204


def test_trainings_are_name_checked_and_shaped(session: Session) -> None:
    c = session.as_(A)

    def add(**kw: Any) -> Any:
        body = {
            "title": "Phonics PD",
            "provider_kind": "district",
            "when_label": "August 2026",
            **kw,
        }
        return c.post("/api/me/trainings", json=body)

    assert add(title="Jamal's PD").status_code == 422
    assert add(when_label="last week").status_code == 422
    assert add(provider_kind="Oak Grove Elementary").status_code == 422
    assert add().status_code == 201


def test_no_admin_code_reads_trainings_or_saved_answers() -> None:
    import inspect

    import app.accounts as accounts
    import app.admin as admin

    for mod in (admin, accounts):
        src = inspect.getsource(mod)
        assert "my_trainings" not in src and "saved_items" not in src
    assert not [p for p in app.openapi()["paths"] if "training" in p and "admin" in p]


def test_library_lists_sources_with_status_and_passage_counts(session: Session, db: Any) -> None:
    db.execute(
        "SELECT set_config('app.actor', 'test', true), set_config('app.reason', 'test', true)"
    )
    db.execute(
        "INSERT INTO sources (source_id, title, year, source_type, status, approved_by, "
        "approved_at, license, attribution, license_snapshot_url, license_checklist, "
        "foundational_allow_list, publisher) VALUES ('src_9100', 'Test guide', 2024, 'study', "
        "'approved', 'rev', now(), 'CC BY', 'x', 'u', '{}'::jsonb, false, 'IES')"
    )
    for i in (1, 2):
        db.execute(
            "INSERT INTO passages (passage_id, source_id, text, page_label) "
            "VALUES (%s, 'src_9100', %s, %s)",
            (f"src_9100_p00{i}", f"Passage {i} text", str(i)),
        )
    lib = session.as_(A).get("/api/library/sources").json()
    assert lib["total"] == lib["current"] + lib["foundational"]
    mine = next(s for s in lib["sources"] if s["source_id"] == "src_9100")
    assert (mine["status"], mine["passages"], mine["publisher"]) == ("current", 2, "IES")
    page = session.as_(A).get("/api/library/sources/src_9100/passages?limit=1").json()
    assert page["total"] == 2 and len(page["passages"]) == 1
    assert page["passages"][0]["text"] == "Passage 1 text"
    more = session.as_(A).get("/api/library/sources/src_9100/passages?offset=1").json()
    assert more["passages"][0]["passage_id"] == "src_9100_p002"
    assert session.as_(A).get("/api/library/sources/src_0001/passages").status_code == 404


def test_library_tags_quote_only_sources_and_leaves_out_permission_ones(
    session: Session, db: Any
) -> None:
    db.execute(
        "SELECT set_config('app.actor', 'test', true), set_config('app.reason', 'test', true)"
    )
    for sid, curation in (("src_9101", "quote_only"), ("src_9102", "permission")):
        db.execute(
            "INSERT INTO sources (source_id, title, year, source_type, status, approved_by, "
            "approved_at, license, attribution, license_snapshot_url, license_checklist, "
            "curation_status) VALUES (%s, 'Held test', 2024, 'study', 'approved', 'rev', now(), "
            "'CC BY-NC-ND', 'x', 'u', '{}'::jsonb, %s)",
            (sid, curation),
        )
        db.execute(
            "INSERT INTO passages (passage_id, source_id, text) VALUES (%s, %s, 'Some text')",
            (f"{sid}_p001", sid),
        )
    lib = session.as_(A).get("/api/library/sources").json()
    by_id = {s["source_id"]: s for s in lib["sources"]}
    assert by_id["src_9101"]["quote_only"] is True
    assert "src_9102" not in by_id  # permission sources never appear, even when approved


def test_library_and_saved_answers_carry_the_original_publication_link(
    session: Session, db: Any
) -> None:
    db.execute(
        "SELECT set_config('app.actor', 'test', true), set_config('app.reason', 'test', true)"
    )
    db.execute(
        "INSERT INTO sources (source_id, title, year, source_type, status, approved_by, "
        "approved_at, license, attribution, license_snapshot_url, license_checklist, url) "
        "VALUES ('src_9200', 'Linked guide', 2024, 'study', 'approved', 'rev', now(), "
        "'CC BY', 'x', 'u', '{}'::jsonb, 'https://doi.org/10.0000/example'), "
        "('src_9201', 'Unlinked guide', 2024, 'study', 'approved', 'rev', now(), "
        "'CC BY', 'x', 'u', '{}'::jsonb, NULL)"
    )
    for sid in ("src_9200", "src_9201"):
        db.execute(
            "INSERT INTO passages (passage_id, source_id, text) VALUES (%s, %s, 'Some text')",
            (f"{sid}_p001", sid),
        )
    lib = session.as_(A).get("/api/library/sources").json()
    by_id = {s["source_id"]: s for s in lib["sources"]}
    assert by_id["src_9200"]["url"] == "https://doi.org/10.0000/example"
    assert by_id["src_9201"]["url"] is None  # no link is ever invented

    # An answer saved before sources had links gets the link from the library when it is opened.
    sources = [
        {"n": 1, "passage_id": f"{sid}_p001", "title": "t", "source_type": "study"}
        for sid in ("src_9200", "src_9201")
    ]
    item_id = add_answer(db, A, "Old answer", "1", sources=sources)
    saved = session.as_(A).get(f"/api/saved-items/{item_id}").json()
    assert [s["url"] for s in saved["payload"]["sources"]] == [
        "https://doi.org/10.0000/example",
        None,
    ]
