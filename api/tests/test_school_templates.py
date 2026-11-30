"""A teacher's own .docx becomes a template structure; the file is kept only if it is clean."""

from __future__ import annotations

import io
from typing import Any

from docx import Document

from tests.dbfix import Session, db, session  # noqa: F401  (fixtures)

A, B = "teacher-a@school.example", "teacher-b@school.example"
DOCX = "application/vnd.openxmlformats-officedocument.wordprocessingml.document"


def headed_docx(extra: str = "") -> bytes:
    d = Document()
    for h in ("General information", "Objective", "Before instruction", "Assessment"):
        d.add_heading(h, level=1)
        d.add_paragraph("Fill this in. " + extra)
    out = io.BytesIO()
    d.save(out)
    return out.getvalue()


def table_docx() -> bytes:
    d = Document()
    t = d.add_table(rows=3, cols=2)
    for i, label in enumerate(("Objective", "Materials", "Closing")):
        t.cell(i, 0).text = label
        t.cell(i, 1).text = ""
    out = io.BytesIO()
    d.save(out)
    return out.getvalue()


def up(c: Any, data: bytes, name: str = "BDA Lesson Plan Template.docx") -> Any:
    return c.post("/api/templates", files={"file": (name, data, DOCX)})


def test_headings_become_the_structure_and_the_clean_file_is_stored(
    session: Session, db: Any
) -> None:  # noqa: F811
    r = up(session.as_(A), headed_docx())
    assert r.status_code == 201, r.text
    t = r.json()
    assert [s["heading"] for s in t["sections"]] == [
        "General information", "Objective", "Before instruction", "Assessment"
    ]  # fmt: skip
    assert t["file_stored"] is True and t["sections_found"] == 4
    row = db.execute("SELECT file FROM teacher_templates WHERE id = %s", (t["id"],)).fetchone()
    assert row["file"] is not None


def test_form_style_template_uses_the_first_column(session: Session) -> None:  # noqa: F811
    t = up(session.as_(A), table_docx()).json()
    assert [s["heading"] for s in t["sections"]] == ["Objective", "Materials", "Closing"]


def test_a_name_keeps_the_file_out_but_the_structure_is_kept(session: Session, db: Any) -> None:  # noqa: F811
    r = up(session.as_(A), headed_docx("Jamal needs more time."))
    assert r.status_code == 201
    t = r.json()
    assert t["file_stored"] is False and "not kept" in t["note"]
    assert db.execute("SELECT file FROM teacher_templates WHERE id=%s", (t["id"],)).fetchone() == {
        "file": None
    }
    assert t["sections_found"] == 4


def test_a_name_in_a_heading_or_file_name_is_not_stored(session: Session) -> None:  # noqa: F811
    d = Document()
    d.add_heading("Jamal's plan", level=1)
    d.add_heading("Objective", level=1)
    out = io.BytesIO()
    d.save(out)
    t = up(session.as_(A), out.getvalue(), name="Jamal template.docx").json()
    assert t["name"] == "My template"
    assert [s["heading"] for s in t["sections"]] == ["Section 1", "Objective"]


def test_bad_files_are_refused(session: Session) -> None:  # noqa: F811
    c = session.as_(A)
    assert up(c, b"not a docx").status_code == 422
    assert up(c, headed_docx(), name="plan.pdf").status_code == 422
    assert up(c, b"x" * 2_000_001).status_code == 422
    empty = io.BytesIO()
    Document().save(empty)
    assert up(c, empty.getvalue()).status_code == 422


def test_templates_are_private_and_can_be_removed(session: Session) -> None:  # noqa: F811
    tid = up(session.as_(A), headed_docx()).json()["id"]
    assert session.as_(B).get("/api/templates").json() == []
    assert session.as_(B).delete(f"/api/templates/{tid}").status_code == 404
    assert [t["id"] for t in session.as_(A).get("/api/templates").json()] == [tid]
    assert session.as_(A).delete(f"/api/templates/{tid}").status_code == 204
