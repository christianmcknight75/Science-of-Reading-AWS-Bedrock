"""Word export (python-docx). The BDA export follows the BDA template's headings, order and table
layout; the gradual-release export follows "Lesson Plan Template 2". Every page carries the footer
"Draft made with Reading Helper. Review before use." Research notes keep their [n] numbers and a
Sources list closes the document, so nothing cited loses its source on paper.
"""

from __future__ import annotations

import io
import re
from copy import deepcopy
from typing import Any

from docx import Document
from docx.document import Document as DocType
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
from docx.shared import Pt, RGBColor
from docx.table import Table, _Cell
from docx.text.paragraph import Paragraph

from . import lesson_templates as lt
from .schemas import DISCLAIMER
from .school_templates import extract_headings

FOOTER = "Draft made with Reading Helper. Review before use."
DOCX_TYPE = "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
BAND_FILL = "D9E2F3"


def _header(doc: DocType) -> None:
    for section in doc.sections:
        p = section.header.paragraphs[0]
        r = p.add_run("Reading Helper")
        r.font.size = Pt(9)
        r.font.bold = True
        r.font.color.rgb = RGBColor(0x20, 0x32, 0xC4)


def _footer(doc: DocType) -> None:
    for section in doc.sections:
        p = section.footer.paragraphs[0]
        p.text = FOOTER
        for r in p.runs:
            r.font.size = Pt(9)
            r.font.color.rgb = RGBColor(0x4B, 0x53, 0x83)


def _shade(cell: _Cell, fill: str) -> None:
    pr = cell._tc.get_or_add_tcPr()
    shd = OxmlElement("w:shd")
    shd.set(qn("w:val"), "clear")
    shd.set(qn("w:color"), "auto")
    shd.set(qn("w:fill"), fill)
    pr.append(shd)


def _cite(numbers: list[int]) -> str:
    return " " + "".join(f"[{n}]" for n in numbers) if numbers else ""


class _Plan:
    """The stored plan, reshaped for writing: text per section, research notes per section."""

    def __init__(self, row: dict[str, Any], tpl: lt.Template) -> None:
        self.row, self.tpl = row, tpl
        c = row["content"]
        self.texts = {s["id"]: s["text"] for s in c["sections"] if s["kind"] == "suggestion"}
        self.research: dict[str | None, list[dict[str, Any]]] = {}
        for s in c["sections"]:
            if s["kind"] == "research":
                self.research.setdefault(s["section_id"], []).append(s)


def _lines(text: str) -> list[str]:
    return [ln.strip().lstrip("-•* ").strip() for ln in text.splitlines() if ln.strip()]


def _write(target: Any, plan: _Plan, ts: lt.TemplateSection, *, bullets: bool = True) -> None:
    """Research notes for the section, then its text (bulleted when it is a list)."""
    first = True

    def para(style: str | None = None) -> Any:
        nonlocal first
        if first and hasattr(target, "paragraphs") and not target.paragraphs[-1].text:
            first = False
            return target.paragraphs[-1]
        first = False
        return target.add_paragraph(style=style) if style else target.add_paragraph()

    for note in plan.research.get(ts.id, []):
        p = para()
        p.add_run("Research says: ").bold = True
        p.add_run(note["text"] + _cite(note["citations"])).italic = True
    lines = _lines(plan.texts.get(ts.id, ""))
    for line in lines:
        p = para("List Bullet" if bullets and ts.type == "list" and len(lines) > 1 else None)
        p.add_run(line)
    if first:
        para()  # keep an empty box for the teacher to fill in


def _adaptations_and_sources(doc: DocType, content: dict[str, Any]) -> None:
    if content["adaptations"]:
        doc.add_heading("Changes for your class", level=2)
        for a in content["adaptations"]:
            p = doc.add_paragraph()
            p.add_run(f"{a['label']}. ").bold = True
            p.add_run(a["note"])
            for ch in a["changes"]:
                b = doc.add_paragraph(style="List Bullet")
                b.add_run(f"{ch['type'].capitalize()}: ").bold = True
                b.add_run(ch["text"] + (f" ({ch['note']})" if ch.get("note") else ""))
    if content["sources"]:
        doc.add_heading("Sources", level=2)
        for s in content["sources"]:
            page = f", page {s['page']}" if s.get("page") else ""
            year = f" ({s['year']})" if s.get("year") else ""
            doc.add_paragraph(f"[{s['n']}] {s['title']}{year}{page}")
    note = doc.add_paragraph(DISCLAIMER)
    for r in note.runs:
        r.font.size = Pt(9)
        r.italic = True


# ------------------------------------------------------------------ BDA
def _row_cell(table: Any, cols: int = 2) -> _Cell:
    row = table.add_row()
    merged: _Cell = row.cells[0].merge(row.cells[cols - 1]) if cols > 1 else row.cells[0]
    return merged


def _bda(doc: DocType, plan: _Plan) -> None:
    doc.add_heading("BDA Lesson Plan Template", level=1)
    table = doc.add_table(rows=0, cols=2)
    table.style = "Table Grid"
    sections = plan.tpl.sections
    i = 0
    while i < len(sections):
        ts = sections[i]
        half = ts.layout == "half"
        if ts.group and not half:
            cell = _row_cell(table)
            cell.paragraphs[0].add_run(ts.group).bold = True
            _shade(cell, BAND_FILL)
        if half and i + 1 < len(sections) and sections[i + 1].layout == "half":
            nxt = sections[i + 1]
            head = table.add_row().cells
            for cell, s in zip(head, (ts, nxt), strict=True):
                cell.paragraphs[0].add_run(s.heading).bold = True
                _shade(cell, BAND_FILL)
            body = table.add_row().cells
            for cell, s in zip(body, (ts, nxt), strict=True):
                _write(cell, plan, s)
            i += 2
            continue
        cell = _row_cell(table)
        cell.paragraphs[0].add_run(f"{ts.heading}:").bold = True
        _write(cell, plan, ts)
        i += 1
    lead = plan.research.get(None, [])
    if lead:
        doc.add_heading("Research behind this lesson", level=2)
        for note in lead:
            p = doc.add_paragraph()
            p.add_run(note["text"] + _cite(note["citations"])).italic = True


# ------------------------------------------------------------------ gradual release (Template 2)
def _gradual(doc: DocType, plan: _Plan) -> None:
    doc.add_heading("Lesson Plan Template", level=1)
    doc.add_paragraph("Teacher Name: ____________________    Date: ____________")
    p = doc.add_paragraph()
    p.add_run("LESSON TITLE: ").bold = True
    p.add_run(plan.row["title"])
    for ts in plan.tpl.sections:
        h = doc.add_paragraph()
        h.add_run(ts.heading + (":" if ts.id in ("standard", "audience") else "")).bold = True
        _write(doc, plan, ts)
    lead = plan.research.get(None, [])
    if lead:
        doc.add_paragraph().add_run("Research behind this lesson").bold = True
        for note in lead:
            doc.add_paragraph().add_run(note["text"] + _cite(note["citations"])).italic = True


# ------------------------------------------------------------------ simple (intervention, phonics)
def _simple(doc: DocType, plan: _Plan) -> None:
    doc.add_heading(plan.row["title"], level=1)
    doc.add_paragraph(f"{plan.tpl.name}. About {plan.row['minutes']} minutes.")
    for ts in plan.tpl.sections:
        doc.add_heading(ts.heading + (f" ({ts.minutes} min)" if ts.minutes else ""), level=2)
        _write(doc, plan, ts)
    lead = plan.research.get(None, [])
    if lead:
        doc.add_heading("Research behind this lesson", level=2)
        for note in lead:
            doc.add_paragraph().add_run(note["text"] + _cite(note["citations"])).italic = True


def _key(text: str) -> str:
    return " ".join(text.split())[:80]


def _replace_text(paragraph: Paragraph, text: str) -> None:
    """Keep the paragraph and the original run properties while replacing sample copy."""
    if not paragraph.runs:
        paragraph.add_run(text)
        return
    paragraph.runs[0].text = text
    for run in paragraph.runs[1:]:
        run.text = ""


def _fill_cell(cell: _Cell, text: str) -> None:
    _replace_text(cell.paragraphs[0], text)
    for paragraph in cell.paragraphs[1:]:
        _replace_text(paragraph, "")


def _schedule_table(table: Table, text: str) -> bool:
    if not table.rows or len(table.rows[0].cells) < 2:
        return False
    header = table.rows[0].cells
    if not re.search(r"\b(?:time|minutes|duration)\b", header[0].text, re.I):
        return False
    if not re.search(
        r"\b(?:activit(?:y|ies)|instruction|steps?|procedure|teaching)\b", header[1].text, re.I
    ):
        return False
    entries = [line.split(" | ", 1) for line in text.splitlines()]
    if not all(len(entry) == 2 and re.fullmatch(r"\d+ min", entry[0]) for entry in entries):
        return False
    for i, (minutes, action) in enumerate(entries, 1):
        if i >= len(table.rows):
            if len(table.rows) > 1:
                table._tbl.append(deepcopy(table.rows[-1]._tr))
            else:
                table.add_row()  # type: ignore[no-untyped-call]
        cells = table.rows[i].cells
        _fill_cell(cells[0], minutes)
        if cells[0]._tc is not cells[1]._tc:
            _fill_cell(cells[1], action)
        else:
            _fill_cell(cells[0], minutes + " | " + action)
    for row in list(table.rows)[len(entries) + 1 :]:
        for cell in row.cells:
            _fill_cell(cell, "")
    return True


def _fill_uploaded_sections(doc: DocType, row: dict[str, Any]) -> None:
    """Replace sample text only in generated regions of the reviewed original."""
    heading_labels = {_key(label) for label in extract_headings(doc)}
    blocks: list[Paragraph | Table] = list(doc.iter_inner_content())
    positioned: dict[str, list[int]] = {}
    for i, block in enumerate(blocks):
        if isinstance(block, Paragraph) and _key(block.text) in heading_labels:
            positioned.setdefault(_key(block.text), []).append(i)
    boundaries = sorted(i for positions in positioned.values() for i in positions)

    # Templates often have a sample grade/topic/duration line below the document title.
    # Replace explicit lesson metadata; preserve generic title text and teacher-only fields.
    for block in blocks[: boundaries[1] if len(boundaries) > 1 else 0]:
        if not isinstance(block, Paragraph) or _key(block.text) in heading_labels:
            continue
        if re.match(r"^Grade\s+[K0-9]+\s*\|.+\|\s*\d+\s*min", block.text, re.I):
            _replace_text(
                block, f"Grade {row['grade']} | {row['skill']} | {row['minutes']} minutes"
            )
        elif re.match(r"^Sample (?:classroom |lesson )?(?:plan|lesson)\b", block.text, re.I):
            _replace_text(block, "")

    form: dict[str, list[_Cell]] = {}
    for table in doc.tables:
        for table_row in table.rows:
            cells = table_row.cells
            if len(cells) > 1 and cells[0]._tc is not cells[1]._tc:
                label = _key(cells[0].text)
                if label in heading_labels:
                    form.setdefault(label, []).append(cells[1])

    for section in row["content"]["sections"]:
        if section["kind"] != "suggestion":
            continue
        label, text = _key(section["heading"]), section["text"]
        if section["type"] == "manual" and not section.get("section_id"):
            continue
        if positioned.get(label) and section.get("section_id"):
            start = positioned[label].pop(0)
            stop = next((index for index in boundaries if index > start), len(blocks))
            region = blocks[start + 1 : stop]
            written_to_table = section.get("minutes") and any(
                _schedule_table(block, text) for block in region if isinstance(block, Table)
            )
            sample = [block for block in region if isinstance(block, Paragraph)]
            if sample:
                _replace_text(sample[0], "" if written_to_table else text)
                for paragraph in sample[1:]:
                    _replace_text(paragraph, "")
            elif text and not written_to_table:
                heading = blocks[start]
                if isinstance(heading, Paragraph):
                    element = OxmlElement("w:p")
                    heading._p.addnext(element)
                    Paragraph(element, heading._parent).add_run(text)
        elif form.get(label) and section.get("section_id"):
            _fill_cell(form[label].pop(0), text)
        elif text:
            doc.add_heading(section["heading"], level=2)
            doc.add_paragraph(text)


def _teacher_plan(doc: DocType, row: dict[str, Any], *, has_original: bool) -> None:
    def key(text: str) -> str:
        return " ".join(text.split())[:80]

    paragraphs: dict[str, list[Paragraph]] = {}
    for paragraph in doc.paragraphs:
        paragraphs.setdefault(key(paragraph.text), []).append(paragraph)
    cells: dict[str, _Cell] = {}
    for table in doc.tables:
        for table_row in table.rows:
            row_cells = table_row.cells
            if row_cells:
                cells.setdefault(key(row_cells[0].text), row_cells[min(1, len(row_cells) - 1)])
    modern = has_original and row["content"].get("custom_headings")
    if modern:
        _fill_uploaded_sections(doc, row)
    if not has_original:
        doc.add_heading(row["title"], level=1)
    for section in row["content"]["sections"]:
        if section["kind"] == "research":
            p = doc.add_paragraph()
            p.add_run("Research says: ").bold = True
            p.add_run(section["text"] + _cite(section["citations"])).italic = True
            continue
        if modern or section["kind"] != "suggestion" or not section["text"]:
            continue
        label = key(section["heading"])
        matches = paragraphs.get(label)
        if matches:
            heading = matches.pop(0)
            element = OxmlElement("w:p")
            heading._p.addnext(element)
            Paragraph(element, heading._parent).add_run(section["text"])
        elif label in cells:
            cells[label].add_paragraph(section["text"])
        else:
            doc.add_heading(section["heading"], level=2)
            doc.add_paragraph(section["text"])


def build_docx(row: dict[str, Any], *, template_file: bytes | None = None) -> bytes:
    if row["template_id"].startswith("teacher:"):
        doc = Document(io.BytesIO(template_file)) if template_file else Document()
        _teacher_plan(doc, row, has_original=template_file is not None)
        doc.add_paragraph(FOOTER)
    else:
        tpl = lt.get(row["template_id"])
        if tpl is None:
            raise ValueError("unknown template")
        plan = _Plan(row, tpl)
        doc = Document()
        {"bda": _bda, "gradual_release": _gradual, "simple": _simple}[tpl.export](doc, plan)
        _header(doc)
        _footer(doc)
    _adaptations_and_sources(doc, row["content"])
    buf = io.BytesIO()
    doc.save(buf)
    return buf.getvalue()
