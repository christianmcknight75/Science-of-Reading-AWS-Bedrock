"""Regression cases for original Word template retention."""

import io
from collections.abc import Callable
from typing import Any
from zipfile import ZipFile

import pytest
from docx import Document
from docx.document import Document as DocType
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
from docx.shared import Inches, Pt, RGBColor

from app.plan_export import build_docx
from app.redact import get_redactor
from app.template_privacy import reviewed_template


def _bytes(doc: DocType) -> bytes:
    out = io.BytesIO()
    doc.save(out)
    return out.getvalue()


def _lesson() -> DocType:
    doc = Document()
    doc.sections[0].left_margin = Inches(1.4)
    p = doc.add_heading("Learning objective", level=1)
    p.runs[0].font.color.rgb = RGBColor(0x21, 0x43, 0x65)
    p.runs[0].font.size = Pt(24)
    doc.add_paragraph("Sample classroom plan • Fictional class • Application testing")
    doc.add_heading("Instructional sequence", level=1)
    table = doc.add_table(rows=2, cols=2)
    table.style = "Table Grid"
    table.cell(0, 0).text = "Time"
    table.cell(0, 1).text = "Teaching steps"
    doc.sections[0].header.paragraphs[0].text = "Phonics practice"
    doc.sections[0].footer.paragraphs[0].text = "Review before classroom use"
    return doc


def test_education_terms_are_retained_and_formatting_survives_export() -> None:
    original = _bytes(_lesson())
    retained = reviewed_template(original, get_redactor())
    assert retained is not None
    with ZipFile(io.BytesIO(original)) as uploaded, ZipFile(io.BytesIO(retained)) as reviewed:
        assert "docProps/thumbnail.jpeg" not in reviewed.namelist()
        for name in (
            "word/document.xml",
            "word/styles.xml",
            "word/header1.xml",
            "word/footer1.xml",
        ):
            assert uploaded.read(name) == reviewed.read(name)

    row: dict[str, Any] = {
        "template_id": "teacher:1",
        "title": "Phonics lesson",
        "content": {
            "sections": [
                {"kind": "suggestion", "heading": "Learning objective", "text": "Blend CVC words."}
            ],
            "adaptations": [],
            "sources": [],
        },
    }
    document = Document(io.BytesIO(build_docx(row, template_file=retained)))
    heading_style = document.paragraphs[0].style
    assert heading_style is not None and heading_style.name == "Heading 1"
    assert document.paragraphs[0].runs[0].font.color.rgb == RGBColor(0x21, 0x43, 0x65)
    assert document.paragraphs[0].runs[0].font.size == Pt(24)
    assert document.paragraphs[1].text == "Blend CVC words."
    table_style = document.tables[0].style
    assert table_style is not None and table_style.name == "Table Grid"
    assert document.tables[0].cell(0, 0).text == "Time"
    assert document.sections[0].left_margin == Inches(1.4)
    assert document.sections[0].header.paragraphs[0].text == "Phonics practice"
    assert document.sections[0].footer.paragraphs[0].text == "Review before classroom use"
    fallback = Document(io.BytesIO(build_docx(row)))
    assert not fallback.tables
    assert "Blend CVC words." in [p.text for p in fallback.paragraphs]


def _split_name(doc: DocType) -> None:
    paragraph = doc.add_paragraph("Student: ")
    paragraph.add_run("Amelia ")
    paragraph.add_run("Rivera").bold = True


def _late_phone(doc: DocType) -> None:
    doc.add_paragraph("Practice phonics. " * 275 + "Parent phone: (601) 555-0123.")


def _comment(doc: DocType) -> None:
    run = doc.add_paragraph().add_run("Review")
    doc.add_comment(run, text="Contact parent@example.test", author="Reviewer")


def _deleted(doc: DocType) -> None:
    paragraph = doc.add_paragraph()
    deletion = OxmlElement("w:del")
    run = OxmlElement("w:r")
    text = OxmlElement("w:delText")
    text.text = "Parent email: guardian@example.test"
    run.append(text)
    deletion.append(run)
    paragraph._p.append(deletion)


def _alt_text(doc: DocType) -> None:
    element = OxmlElement("w:sdt")
    props = OxmlElement("w:sdtPr")
    alias = OxmlElement("w:alias")
    alias.set(qn("w:val"), "guardian@example.test")
    props.append(alias)
    element.append(props)
    doc.add_paragraph()._p.addnext(element)


def test_opaque_package_part_prevents_retention() -> None:
    archive = io.BytesIO(_bytes(_lesson()))
    with ZipFile(archive, "a") as docx:
        docx.writestr("word/embeddings/example.bin", b"unchecked embedded file")
    assert reviewed_template(archive.getvalue(), get_redactor()) is None


@pytest.mark.parametrize(
    "add_pii",
    [
        _split_name,
        _late_phone,
        _comment,
        _deleted,
        _alt_text,
        lambda d: d.sections[0].header.paragraphs[0].add_run(" Amelia Rivera"),
        lambda d: d.sections[0].footer.paragraphs[0].add_run(" guardian@example.test"),
        lambda d: setattr(d.core_properties, "author", "Amelia Rivera"),
        lambda d: d.tables[0].cell(1, 1).add_paragraph("Student ID 73489216"),
    ],
    ids=[
        "split-name",
        "late-phone",
        "comment",
        "deleted",
        "control-label",
        "header",
        "footer",
        "metadata",
        "table-id",
    ],
)
def test_pii_in_each_document_location_prevents_retention(
    add_pii: Callable[[DocType], Any],
) -> None:
    doc = _lesson()
    add_pii(doc)
    assert reviewed_template(_bytes(doc), get_redactor()) is None
