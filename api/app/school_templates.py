"""POST /api/templates: the teacher's own .docx becomes a template structure (its headings).

The structure is stored. The original is retained only when its readable package content
passes privacy review. This endpoint does not call a model.
"""

from __future__ import annotations

import io
import json
from collections.abc import AsyncGenerator
from typing import Any

from docx import Document
from fastapi import APIRouter, HTTPException, Request, Response
from fastapi.concurrency import run_in_threadpool
from pydantic import BaseModel
from python_multipart.exceptions import MultipartParseError
from starlette.datastructures import UploadFile
from starlette.formparsers import MultiPartException, MultiPartParser

from .groups import Conn, Red, User
from .privacy import template_text_is_safe
from .template_privacy import check_package_size, reviewed_template

router = APIRouter(prefix="/api/templates")
MAX_BYTES = 2_000_000
MAX_FORM_BYTES = MAX_BYTES + 16_384  # allow for the filename and multipart framing
MAX_TEMPLATES = 5
MAX_HEADINGS = 40
DOCX = "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
NOT_DOCX = "That does not look like a Word (.docx) file. Please save your template as .docx."
TOO_BIG = "That file is too big. Please use a template under 2 MB."


class Section(BaseModel):
    id: str
    heading: str
    position: int
    title: bool = False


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


def _document_title(doc: Any) -> str | None:
    return next(
        (
            p.text.strip()
            for p in doc.paragraphs
            if p.style and p.style.name.lower() == "title" and p.text.strip()
        ),
        None,
    )


def legacy_document_title(data: bytes) -> str | None:
    """Read the style marker for older retained files. The caller only matches stored labels."""
    try:
        check_package_size(data)
        title = _document_title(Document(io.BytesIO(data)))
    except Exception:  # malformed or unsupported legacy package
        return None
    return " ".join(title.split())[:80] if title else None


async def _upload_bytes(request: Request) -> tuple[str, bytes]:
    # With no FastAPI form dependency, authentication runs before body parsing.
    async def chunks() -> AsyncGenerator[bytes, None]:
        total = 0
        async for chunk in request.stream():
            total += len(chunk)
            if total > MAX_FORM_BYTES:
                raise MultiPartException(TOO_BIG)
            yield chunk

    if not request.headers.get("content-type", "").lower().startswith("multipart/form-data"):
        raise HTTPException(422, NOT_DOCX)
    try:
        form = await MultiPartParser(request.headers, chunks(), max_files=1, max_fields=1).parse()
    except MultiPartException as exc:
        raise HTTPException(422, TOO_BIG if exc.message == TOO_BIG else NOT_DOCX) from None
    except MultipartParseError:
        raise HTTPException(422, NOT_DOCX) from None
    try:
        file = form.get("file")
        if not isinstance(file, UploadFile) or not (file.filename or "").lower().endswith(".docx"):
            raise HTTPException(422, NOT_DOCX)
        data = await file.read(MAX_BYTES + 1)
        filename = file.filename or ""
    finally:
        await form.close()
    if len(data) > MAX_BYTES:
        raise HTTPException(422, TOO_BIG)
    return filename, data


@router.post(
    "",
    response_model=TemplateOut,
    status_code=201,
    openapi_extra={
        "requestBody": {
            "required": True,
            "content": {
                "multipart/form-data": {
                    "schema": {
                        "type": "object",
                        "required": ["file"],
                        "properties": {"file": {"type": "string", "format": "binary"}},
                    }
                }
            },
        }
    },
)
async def upload(request: Request, user: User, conn: Conn, red: Red) -> TemplateOut:
    filename, data = await _upload_bytes(request)
    try:
        check_package_size(data)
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
    title = _document_title(doc)
    if title and title not in found:
        found = [title, *found][:MAX_HEADINGS]
    sections: list[dict[str, Any]] = []
    for i, h in enumerate(found, 1):
        text = " ".join(h.split())[:80]
        sections.append(
            {
                "id": f"s{i}",
                "heading": text if template_text_is_safe(red, h) else f"Section {i}",
                "position": i,
                "title": i == 1 and h == title,
            }
        )
    stem = filename.rsplit(".", 1)[0]
    name = (
        stem[:80] if stem and template_text_is_safe(red, stem.replace("_", " ")) else "My template"
    )
    retained = await run_in_threadpool(reviewed_template, data, red)
    row = conn.execute(
        "INSERT INTO teacher_templates (owner, name, structure, file_stored, file) "
        "VALUES (%s, %s, %s::jsonb, %s, %s) RETURNING *",
        (user, name, json.dumps(sections), retained is not None, retained),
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
            else "Your sections are saved. The file itself was not kept because it may contain "
            "personal information or content that could not be checked."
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
