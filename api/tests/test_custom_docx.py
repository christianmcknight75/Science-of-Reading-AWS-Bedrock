"""Custom DOCX generation through the authenticated API, with synthetic evidence only."""

from __future__ import annotations

import io
import os
from pathlib import Path
from typing import Any

import pytest
from docx import Document
from docx.document import Document as DocType
from docx.shared import Inches, Pt

from app import qa, retrieval
from app.fake_llm import LocalFakeLLM
from app.llm import LLMResult
from app.main import app
from tests.dbfix import Session, db, session  # noqa: F401
from tests.fakes import passage

SKILL = "Common vowel teams"
TITLE = "Reading workshop planner"
HEADINGS = {
    "styled": (
        "Learning goal",
        "Materials and prior knowledge",
        "Instructional sequence",
        "Differentiation and assessment",
        "Classroom review checklist",
        "Teacher name",
    ),
    "bold": (
        "Learning outcome",
        "Opening",
        "Modeling",
        "Guided practice",
        "Independent practice",
        "Closing",
        "Evidence of learning",
        "Date",
    ),
    "form": (
        "Sound focus",
        "Supplies and prerequisites",
        "Procedure",
        "Support and assessment",
        "Teacher review",
        "Class period",
    ),
    "actual": (
        "Learning objective",
        "Materials and prior knowledge",
        "Instructional sequence",
        "Differentiation and assessment",
        "Review before classroom use",
    ),
}
OLD = "Read ship and shop aloud as a sample."


def fixture_doc(layout: str) -> DocType:
    doc = Document()
    doc.add_paragraph(TITLE, style="Title")
    doc.sections[0].left_margin = Inches(0.8)
    doc.sections[0].header.paragraphs[0].text = "Reading workshop"
    doc.sections[0].footer.paragraphs[0].text = "Review before use"
    if layout == "form":
        table = doc.add_table(rows=0, cols=2)
        table.style = "Table Grid"
        for label in HEADINGS[layout]:
            row = table.add_row().cells
            row[0].text = label
            row[1].text = OLD
    else:
        for label in HEADINGS[layout]:
            if layout == "bold":
                doc.add_paragraph().add_run(label).bold = True
            else:
                doc.add_heading(label, level=1).runs[0].font.size = Pt(16)
            if label == "Instructional sequence":
                table = doc.add_table(rows=1, cols=2)
                table.style = "Table Grid"
                table.rows[0].cells[0].text = "Time"
                table.rows[0].cells[1].text = "Teacher and student activity"
                for _ in range(5):
                    row = table.add_row().cells
                    row[0].text = "5 min"
                    row[1].text = OLD
                    row[1].paragraphs[0].runs[0].italic = True
            else:
                doc.add_paragraph().add_run(OLD).font.name = "Aptos"
    return doc


def text_of(doc: DocType) -> str:
    paragraphs = [p.text for p in doc.paragraphs]
    return "\n".join(paragraphs + [c.text for t in doc.tables for r in t.rows for c in r.cells])


@pytest.mark.parametrize("layout", ["styled", "bold", "form", "actual"])
def test_uploaded_labels_drive_complete_draft_and_word_export(
    layout: str, session: Session, monkeypatch: pytest.MonkeyPatch, db: Any
) -> None:
    if layout == "actual":
        filename = os.getenv("CUSTOM_DOCX_SAMPLE")
        if not filename:
            pytest.skip("Set CUSTOM_DOCX_SAMPLE to run the supplied untracked Word sample.")
        initial = Path(filename).read_bytes()
        original = Document(io.BytesIO(initial))
    else:
        original = fixture_doc(layout)
        buffer = io.BytesIO()
        original.save(buffer)
        initial = buffer.getvalue()
    monkeypatch.setattr(retrieval, "search", lambda *a, **k: [passage()])
    app.dependency_overrides[qa.get_llm] = LocalFakeLLM
    client = session.as_("teacher@school.example")
    uploaded = client.post("/api/templates", files={"file": (f"{layout}.docx", initial)})
    assert uploaded.status_code == 201, uploaded.text
    assert uploaded.json()["file_stored"], uploaded.text
    tid = f"teacher:{uploaded.json()['id']}"
    if layout == "styled":
        db.execute(
            "UPDATE teacher_templates SET structure = ("
            "SELECT jsonb_agg(item - 'title') FROM jsonb_array_elements(structure) AS item"
            ") WHERE id = %s",
            (uploaded.json()["id"],),
        )
    response = client.post(
        "/api/lesson-plans/draft",
        json={
            "template_id": tid,
            "grade": "1",
            "skill": SKILL,
            "minutes": 23,
        },
    )
    assert response.status_code == 200, response.text
    plan = response.json()
    assert plan["template_id"] == tid
    assert plan["template_title"] == original.paragraphs[0].text
    assert plan["research_says"] and plan["sources"]
    sections = {s["heading"]: s for s in plan["sections"] if s["kind"] == "suggestion"}
    assert tuple(sections)[: len(HEADINGS[layout])] == HEADINGS[layout]
    assert TITLE not in sections and "Reading lesson plan" not in sections
    assert sum(s["minutes"] or 0 for s in sections.values()) == 23
    steps = [line for s in sections.values() if s["minutes"] for line in s["text"].splitlines()]
    assert len(steps) == 5
    assert sum(int(line.split()[0]) for line in steps) == 23
    assert all(word in "\n".join(steps) for word in ("rain", "play", "train", "day"))
    assert all(
        any(phase in line for line in steps)
        for phase in ("Review:", "Model:", "Guide:", "Apply:", "Check:")
    )
    for section in sections.values():
        if section["type"] == "manual":
            assert section["text"] == ""
        else:
            assert SKILL in section["text"]
            assert len(section["text"]) >= 30
    exported = client.get(f"/api/lesson-plans/{plan['id']}/export.docx")
    assert exported.status_code == 200
    word = Document(io.BytesIO(exported.content))
    original_title = original.paragraphs[0]
    assert word.paragraphs[0].text == original_title.text
    assert word.paragraphs[0]._p.xml == original_title._p.xml
    assert len(word.tables) == len(original.tables)
    assert word.sections[0]._sectPr.xml == original.sections[0]._sectPr.xml
    original_section, exported_section = original.sections[0], word.sections[0]
    assert exported_section.header.paragraphs[0].text == original_section.header.paragraphs[0].text
    assert exported_section.footer.paragraphs[0].text == original_section.footer.paragraphs[0].text
    content = text_of(word)
    assert OLD not in content
    for section in sections.values():
        for line in section["text"].splitlines():
            assert line.split(" | ", 1)[-1] in content
    if layout == "actual":
        assert "sh-i-p" not in content and "A fish is in a dish" not in content
        assert "23 minutes" in content and "30 minutes" not in content
        assert sum(int(r.cells[0].text.split()[0]) for r in list(word.tables[0].rows)[1:]) == 23
    if layout == "styled":
        assert word.tables[0].rows[1].cells[1].paragraphs[0].runs[0].italic
        assert word.paragraphs[1].runs[0].font.size == Pt(16)
        assert word.paragraphs[2].runs[0].font.name == "Aptos"


def test_missing_custom_section_returns_no_partial_draft(
    session: Session, monkeypatch: pytest.MonkeyPatch
) -> None:
    class IncompleteModel(LocalFakeLLM):
        def converse(self, **kwargs: Any) -> LLMResult:
            result = super().converse(**kwargs)
            if result.tool_input and "idea" in result.tool_input:
                result.tool_input["idea"]["custom_sections"].pop("s3")
            return result

    monkeypatch.setattr(retrieval, "search", lambda *a, **k: [passage()])
    app.dependency_overrides[qa.get_llm] = IncompleteModel
    client = session.as_("teacher@school.example")
    buffer = io.BytesIO()
    fixture_doc("styled").save(buffer)
    upload = client.post("/api/templates", files={"file": ("test.docx", buffer.getvalue())})
    response = client.post(
        "/api/lesson-plans/draft",
        json={
            "template_id": f"teacher:{upload.json()['id']}",
            "grade": "1",
            "skill": SKILL,
            "minutes": 20,
        },
    )
    assert response.status_code == 503
    assert "complete every instructional section" in response.json()["detail"]
