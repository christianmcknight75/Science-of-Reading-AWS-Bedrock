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
from app.custom_plan_text import ACTIVITY_LIMIT, VERIFY_ACTION, claim_phrases, teaching_text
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


LONG_STEPS = tuple(
    f"{phase}: Write {word} on the board. Ask learners to circle the two letters of the vowel "
    f"team in {word} before reading it. Give them quiet think time and ask partners to explain "
    "how they blended the word. Listen for each sound, then model how to correct a missed sound. "
    f"Ask each learner to read {word} again and check the vowel team."
    for phase, word in [
        ("Review", "rain"),
        ("Model", "boat"),
        ("Guide", "train"),
        ("Apply", "coat"),
        ("Check", "seat"),
    ]
)
REJECTED_TEXT = "Reading fluency invariably doubles after a single vowel lesson."
REJECTED_QUOTE = "Children require exactly forty seven seconds to read this pattern."


class DetailedModel(LocalFakeLLM):
    """An actual-size custom draft with citations mixed into suggestions, as in production."""

    def converse(self, **kwargs: Any) -> LLMResult:
        result = super().converse(**kwargs)
        if kwargs["tool"].name != "submit_plan" or result.tool_input is None:
            return result
        result.tool_input["claims"].append(
            {
                "text": REJECTED_TEXT,
                "passage_ids": ["src_0011_p001"],
                "quote": REJECTED_QUOTE,
            }
        )
        idea = result.tool_input["idea"]
        slots = idea["custom_sections"]
        timed_id = next(key for key, value in slots.items() if isinstance(value, list))
        slots[timed_id] = [
            {"text": text, "minutes": minutes}
            for text, minutes in zip(LONG_STEPS, (3, 5, 5, 5, 2), strict=True)
        ]
        slots["s2"] += "\n" + REJECTED_TEXT
        slots["s3"] += '\nRead these exact words: "' + REJECTED_QUOTE + '"'
        slots["s5"] += "\nLearners always gain 20 points (Martin, 2019)."
        slots["s6"] += "\nCheck claim 3 against [3].\nAccording to the study, this never fails."
        idea["adaptations"] = {
            "tier2": [
                {"type": "accommodation", "text": "According to Jones, small groups cure errors."},
                {"type": "accommodation", "text": "Have learners mark one vowel team per card."},
            ]
        }
        return result


def test_long_activities_and_only_verified_references_survive_in_plan_and_word(
    session: Session, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(retrieval, "search", lambda *a, **k: [passage()])
    app.dependency_overrides[qa.get_llm] = DetailedModel
    client = session.as_("teacher@school.example")
    buffer = io.BytesIO()
    fixture_doc("styled").save(buffer)
    upload = client.post("/api/templates", files={"file": ("test.docx", buffer.getvalue())})
    assert upload.status_code == 201 and upload.json()["file_stored"]
    drafted = client.post(
        "/api/lesson-plans/draft",
        json={
            "template_id": f"teacher:{upload.json()['id']}",
            "grade": "1",
            "skill": SKILL,
            "minutes": 20,
            "profiles": ["whole_class", "tier2"],
        },
    )
    assert drafted.status_code == 200, drafted.text
    plan = drafted.json()
    assert len(plan["research_says"]) == 1
    assert plan["research_says"][0]["citations"] == [plan["sources"][0]["n"]]
    assert plan["evidence_label"] != "unsupported"
    sections = {s["heading"]: s for s in plan["sections"] if s["kind"] == "suggestion"}
    timed = sections["Instructional sequence"]
    assert len(timed["text"]) > 1500
    assert all(240 < len(text) < ACTIVITY_LIMIT for text in LONG_STEPS)
    lines = timed["text"].splitlines()
    assert tuple(line.split(" | ", 1)[1] for line in lines) == LONG_STEPS
    assert sum(int(line.split()[0]) for line in lines) == 20
    assert VERIFY_ACTION in sections["Classroom review checklist"]["text"]
    edited = client.put(
        f"/api/lesson-plans/{plan['id']}",
        json={
            "sections": {timed["id"]: timed["text"]},
        },
    )
    assert edited.status_code == 200
    assert (
        next(s for s in edited.json()["sections"] if s["id"] == timed["id"])["text"]
        == timed["text"]
    )
    exported = client.get(f"/api/lesson-plans/{plan['id']}/export.docx")
    assert exported.status_code == 200
    word = Document(io.BytesIO(exported.content))
    assert tuple(row.cells[1].text for row in list(word.tables[0].rows)[1:]) == LONG_STEPS
    assert VERIFY_ACTION in text_of(word)
    for unsafe in (
        REJECTED_TEXT,
        REJECTED_QUOTE,
        "Martin, 2019",
        "claim 3",
        "[3]",
        "this never fails",
        "small groups cure errors",
    ):
        assert unsafe not in drafted.text
        assert unsafe not in text_of(word)


@pytest.mark.parametrize(
    "ending",
    [" and cont", " Say this:", " Wait...", " " + "example " * 100 + "Read it."],
)
def test_unfinished_or_oversize_activity_is_rejected(ending: str) -> None:
    value = LONG_STEPS[0] + ending
    assert teaching_text(value, ACTIVITY_LIMIT, set(), complete_activity=True) == ""


@pytest.mark.parametrize(
    "copy",
    [
        "According to the National Reading Panel, the routine always works.",
        "This has an unsupported footnote [4].",
        "Source #5 confirms that every learner makes progress.",
        "The other activity always boosts scores (Lee et al., 2018).",
        "Students always improve scores\u2075.",
        "The punctuation was normalized after verifi\u200bed claim 3.",
        "This was documented (2021).",
        "\u201cLearners require exactly four repetitions before they can blend.\u201d",
        "> This is pasted as an unattributed quotation.",
        REJECTED_TEXT.lower(),
    ],
)
def test_instructional_copy_does_not_keep_research_references(copy: str) -> None:
    prompt = 'Say: "Underline the vowel team and then read the word aloud."'
    assert teaching_text(prompt + "\n" + copy, ACTIVITY_LIMIT, claim_phrases([REJECTED_TEXT])) == (
        prompt + "\n" + VERIFY_ACTION
    )
