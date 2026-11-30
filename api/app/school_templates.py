"""POST /api/templates: the teacher's own .docx becomes a template structure (its headings).

The structure is stored. The file itself is stored only when every line in it passes the name
check (no names of children, schools or people). Nothing here calls a model.
"""

from __future__ import annotations

import io
import json
from typing import Annotated, Any

from docx import Document
from fastapi import APIRouter, File, HTTPException, Response, UploadFile
from pydantic import BaseModel

from .features import BadInput
from .groups import Conn, Red, User
from .privacy import clean_text

router = APIRouter(prefix="/api/templates")
MAX_BYTES = 2_000_000
MAX_TEMPLATES = 5
MAX_HEADINGS = 40
DOCX = "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
NOT_DOCX = "That does not look like a Word (.docx) file. Please save your template as .docx."


class Section(BaseModel):
    id: str
    heading: str
    position: int


class TemplateOut(BaseModel):
    id: int
    name: str
    sections: list[Section]
    sections_found: int
    file_stored: bool
    note: str
    created_at: str


def _heading_style(p: Any) -> bool:
    name = (p.style.name if p.style is not None else "") or ""
    return name.lower().startswith(("heading", "title"))


def extract_headings(doc: Any) -> list[str]:
    """Headings by style; else the first-column labels of a table (a form-style template);
    else short bold-only lines. The first way that finds at least two wins."""
    by_style = [p.text.strip() for p in doc.paragraphs if _heading_style(p) and p.text.strip()]
    if len(by_style) >= 2:
        return by_style
    labels: list[str] = []
    for table in doc.tables:
        for row in table.rows:
            cells = row.cells
            if cells and cells[0].text.strip():
                text = " ".join(cells[0].text.split())
                if len(text) <= 60 and text not in labels:
                    labels.append(text)
    if len(labels) >= 2:
        return labels
    bold = [
        p.text.strip()
        for p in doc.paragraphs
        if p.text.strip()
        and len(p.text.strip()) <= 60
        and p.runs
        and all(r.bold for r in p.runs if r.text.strip())
    ]
    return bold if len(bold) >= 2 else by_style or labels or bold


def all_lines(doc: Any) -> list[str]:
    lines = [p.text for p in doc.paragraphs if p.text.strip()]
    for table in doc.tables:
        for row in table.rows:
            lines.extend(c.text for c in row.cells if c.text.strip())
    return lines


def _passes(red: Any, line: str) -> bool:
    try:
        clean_text(red, line, limit=2000)
    except BadInput:
        return False
    return True


@router.post("", response_model=TemplateOut, status_code=201)
async def upload(
    user: User, conn: Conn, red: Red, file: Annotated[UploadFile, File()]
) -> TemplateOut:
    data = await file.read(MAX_BYTES + 1)
    if len(data) > MAX_BYTES:
        raise HTTPException(422, "That file is too big. Please use a template under 2 MB.")
    if not (file.filename or "").lower().endswith(".docx"):
        raise HTTPException(422, NOT_DOCX)
    try:
        doc = Document(io.BytesIO(data))
    except Exception as exc:
        raise HTTPException(422, NOT_DOCX) from exc
    n = conn.execute(
        "SELECT count(*) AS n FROM teacher_templates WHERE owner = %s", (user,)
    ).fetchone()
    if n and int(n["n"]) >= MAX_TEMPLATES:
        raise HTTPException(422, f"You can keep up to {MAX_TEMPLATES} templates. Remove one first.")
    found = extract_headings(doc)[:MAX_HEADINGS]
    if len(found) < 2:
        raise HTTPException(
            422, "I could not find sections in that file. Use headings or a table of labels."
        )
    sections: list[dict[str, Any]] = []
    for i, h in enumerate(found, 1):
        text = " ".join(h.split())[:80]
        sections.append(
            {
                "id": f"s{i}",
                "heading": text if _passes(red, text) else f"Section {i}",
                "position": i,
            }
        )
    stem = (file.filename or "").rsplit(".", 1)[0]
    name = stem[:80] if stem and _passes(red, stem) else "My template"
    clean = all(_passes(red, ln) for ln in all_lines(doc))  # one name anywhere keeps the file out
    row = conn.execute(
        "INSERT INTO teacher_templates (owner, name, structure, file_stored, file) "
        "VALUES (%s, %s, %s::jsonb, %s, %s) RETURNING *",
        (user, name, json.dumps(sections), clean, data if clean else None),
    ).fetchone()
    conn.commit()
    if row is None:
        raise RuntimeError("the database returned no row")
    return _out(row)


def _out(row: dict[str, Any]) -> TemplateOut:
    stored = bool(row["file_stored"])
    return TemplateOut(
        id=row["id"],
        name=row["name"],
        sections=[Section(**s) for s in row["structure"]],
        sections_found=len(row["structure"]),
        file_stored=stored,
        note=(
            "Your sections are saved."
            if stored
            else "Your sections are saved. The file itself was not kept because it seems to "
            "hold a name or school."
        ),
        created_at=row["created_at"].isoformat(),
    )


@router.get("", response_model=list[TemplateOut])
def list_mine(user: User, conn: Conn) -> list[TemplateOut]:
    rows = conn.execute(
        "SELECT id, name, structure, file_stored, created_at FROM teacher_templates "
        "WHERE owner = %s ORDER BY id DESC",
        (user,),
    ).fetchall()
    return [_out(r) for r in rows]


@router.delete("/{tid}", status_code=204)
def delete_mine(tid: int, user: User, conn: Conn) -> Response:
    row = conn.execute(
        "DELETE FROM teacher_templates WHERE id = %s AND owner = %s RETURNING id", (tid, user)
    ).fetchone()
    if row is None:
        raise HTTPException(404, "I could not find that template.")
    conn.commit()
    return Response(status_code=204)
