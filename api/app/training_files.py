"""A teacher's own training files: /api/me/trainings/{tid}/files.

The file is read, its text is redacted, cut into passages, embedded and stored, all in one
transaction. The original file is never kept, only the redacted text. Rows belong to one teacher:
every query here (and the retrieval query) filters on the owner, so nobody else can see, search or
delete them. Nothing from a file is ever logged; only counts are.
"""

from __future__ import annotations

import io
import logging
import re
from collections.abc import AsyncGenerator
from dataclasses import dataclass
from datetime import datetime
from typing import Annotated, Any
from uuid import UUID

from docx import Document
from fastapi import APIRouter, Depends, HTTPException, Request, Response
from fastapi.concurrency import run_in_threadpool
from ingest.sor_ingest.chunking import Block, chunk_blocks
from pydantic import BaseModel
from python_multipart.exceptions import MultipartParseError
from starlette.datastructures import UploadFile
from starlette.formparsers import MultiPartException, MultiPartParser

from .embedding import QueryEmbedder
from .groups import Conn, Red, User, _iso
from .qa import get_embedder
from .ratelimit import RateLimiter
from .template_privacy import check_package_size

log = logging.getLogger(__name__)
router = APIRouter(prefix="/api/me/trainings")

MAX_FILES_PER_TRAINING = 5
MAX_BYTES = 10_000_000  # 10 MB per file
MAX_FORM_BYTES = MAX_FILES_PER_TRAINING * MAX_BYTES + 65_536
MAX_PAGES = 300
MAX_CHUNKS_PER_FILE = 120
MIN_CHARS_PER_PAGE = 25  # below this a PDF is treated as a scan
MAX_UPLOADS_PER_HOUR = 30

NOT_SUPPORTED = (
    "That file type isn't supported. Please use a PDF, a Word (.docx) file or a .txt file."
)
TOO_BIG = "That file is over 10 MB. Please use a smaller one."
SCAN = (
    "This PDF looks like a scan, so I can't read its text. Try the original file or a Word version."
)
EMPTY = "I could not find any text in that file."
UNREADABLE = "I could not read that file. Please try the original, or save it again as a PDF."
TOO_MANY = f"You can add up to {MAX_FILES_PER_TRAINING} files to one training. Remove one first."
SLOW_DOWN = "You have added a lot of files in a short time. Please try again a little later."
NOT_FOUND = "I could not find that training."
SAVED_NOTE = "We keep the text, not the file."


# ------------------------------------------------------------------ type and size checks
@dataclass(frozen=True)
class Upload:
    name: str
    data: bytes


def clean_name(raw: str) -> str:
    """Just the file name: no folders, no control characters, at most 120 characters."""
    base = re.split(r"[\\/]", raw)[-1]
    base = "".join(ch for ch in base if ch.isprintable()).strip()
    return base[:120]


def sniff(name: str, data: bytes) -> str:
    """'pdf' | 'docx' | 'txt' decided by the content, and it must agree with the extension."""
    ext = name.lower().rsplit(".", 1)[-1] if "." in name else ""
    if ext == "pdf" and data[:5] == b"%PDF-":
        return "pdf"
    if ext == "docx" and data[:4] == b"PK\x03\x04":
        return "docx"
    if ext == "txt" and b"\x00" not in data[:4096]:
        return "txt"
    raise HTTPException(422, NOT_SUPPORTED)


# ------------------------------------------------------------------ text extraction
Page = tuple[int, str]  # (page number, text)


def extract_pdf(data: bytes) -> list[Page]:
    from pypdf import PdfReader

    try:
        reader = PdfReader(io.BytesIO(data))
        if reader.is_encrypted:
            raise HTTPException(422, UNREADABLE)
        total = len(reader.pages)
        if total > MAX_PAGES:
            raise HTTPException(
                422, f"That PDF has more than {MAX_PAGES} pages. Please add a shorter one."
            )
        pages = [(i, (page.extract_text() or "").strip()) for i, page in enumerate(reader.pages, 1)]
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(422, UNREADABLE) from exc
    if sum(len(t) for _, t in pages) < MIN_CHARS_PER_PAGE * max(1, total):
        raise HTTPException(422, SCAN)
    return pages


def extract_docx(data: bytes) -> list[Page]:
    try:
        check_package_size(data)
        doc = Document(io.BytesIO(data))
        parts = [p.text for p in doc.paragraphs if p.text.strip()]
        for table in doc.tables:
            for row in table.rows:
                cells = [c.text.strip() for c in row.cells if c.text.strip()]
                if cells:
                    parts.append(" | ".join(dict.fromkeys(cells)))
    except Exception as exc:
        raise HTTPException(422, UNREADABLE) from exc
    return [(1, "\n\n".join(parts))]


def extract_txt(data: bytes) -> list[Page]:
    try:
        return [(1, data.decode("utf-8-sig"))]
    except UnicodeDecodeError as exc:
        raise HTTPException(422, "Please save that text file as UTF-8 and try again.") from exc


def extract(kind: str, data: bytes) -> list[Page]:
    return {"pdf": extract_pdf, "docx": extract_docx, "txt": extract_txt}[kind](data)


# ------------------------------------------------------------------ redact, chunk
def to_chunks(pages: list[Page], red: Red) -> list[tuple[int, str]]:
    """Redacted passages (page, text), cut with the same chunker the research library uses."""
    blocks: list[Block] = []
    for number, text in pages:
        for para in re.split(r"\n\s*\n|\r\n\s*\r\n", text):
            para = " ".join(para.split())
            if not para:
                continue
            for start in range(0, len(para), 3800):  # keep each Presidio call small
                safe = red.redact(para[start : start + 3800]).strip()
                if safe:
                    blocks.append(Block(text=safe, page=number))
    if not blocks:
        raise HTTPException(422, EMPTY)
    return [(p.page, p.text) for p in chunk_blocks("tp", blocks)][:MAX_CHUNKS_PER_FILE]


# ------------------------------------------------------------------ output
class TrainingFileOut(BaseModel):
    id: str
    training_id: int
    file_name: str
    pages: int
    added_at: str


class TrainingFileList(BaseModel):
    items: list[TrainingFileOut]
    note: str = SAVED_NOTE


def _out(r: dict[str, Any]) -> TrainingFileOut:
    return TrainingFileOut(
        id=str(r["id"]),
        training_id=int(r["training_id"]),
        file_name=r["file_name"],
        pages=int(r["pages"]),
        added_at=_iso(r["created_at"])
        if isinstance(r["created_at"], datetime)
        else str(r["created_at"]),
    )


def files_for(conn: Any, owner: str, training_ids: list[int]) -> dict[int, list[TrainingFileOut]]:
    """Files of these trainings, only the ones owned by `owner`."""
    if not training_ids:
        return {}
    rows = conn.execute(
        "SELECT id, training_id, file_name, pages, created_at FROM training_files "
        "WHERE owner = %s AND training_id = ANY(%s) ORDER BY created_at, id",
        (owner, training_ids),
    ).fetchall()
    out: dict[int, list[TrainingFileOut]] = {}
    for r in rows:
        out.setdefault(int(r["training_id"]), []).append(_out(r))
    return out


def _own_training(conn: Any, owner: str, tid: int) -> None:
    row = conn.execute(
        "SELECT id FROM my_trainings WHERE id = %s AND owner = %s", (tid, owner)
    ).fetchone()
    if row is None:
        raise HTTPException(404, NOT_FOUND)


@router.get("/{tid}/files", response_model=TrainingFileList)
def list_files(tid: int, user: User, conn: Conn) -> TrainingFileList:
    _own_training(conn, user, tid)
    return TrainingFileList(items=files_for(conn, user, [tid]).get(tid, []))


@router.delete("/{tid}/files/{fid}", status_code=204)
def delete_file(tid: int, fid: UUID, user: User, conn: Conn) -> Response:
    row = conn.execute(
        "DELETE FROM training_files WHERE id = %s AND training_id = %s AND owner = %s RETURNING id",
        (fid, tid, user),
    ).fetchone()
    if row is None:
        raise HTTPException(404, "I could not find that file.")
    conn.commit()  # its passages go with it (ON DELETE CASCADE)
    return Response(status_code=204)


# ------------------------------------------------------------------ upload
_limiter_hour = RateLimiter(MAX_UPLOADS_PER_HOUR, window_s=3600.0)


def upload_limiter() -> RateLimiter:
    return _limiter_hour


async def _read_files(request: Request) -> list[Upload]:
    async def chunks() -> AsyncGenerator[bytes, None]:
        total = 0
        async for chunk in request.stream():
            total += len(chunk)
            if total > MAX_FORM_BYTES:
                raise MultiPartException(TOO_BIG)
            yield chunk

    if not request.headers.get("content-type", "").lower().startswith("multipart/form-data"):
        raise HTTPException(422, NOT_SUPPORTED)
    try:
        form = await MultiPartParser(
            request.headers, chunks(), max_files=MAX_FILES_PER_TRAINING, max_fields=1
        ).parse()
    except MultiPartException as exc:
        raise HTTPException(422, TOO_BIG if exc.message == TOO_BIG else NOT_SUPPORTED) from None
    except MultipartParseError:
        raise HTTPException(422, NOT_SUPPORTED) from None
    out: list[Upload] = []
    try:
        for value in form.getlist("files"):
            if not isinstance(value, UploadFile):
                continue
            data = await value.read(MAX_BYTES + 1)
            if len(data) > MAX_BYTES:  # size before anything is parsed
                raise HTTPException(422, TOO_BIG)
            out.append(Upload(clean_name(value.filename or ""), data))
    finally:
        await form.close()
    if not out:
        raise HTTPException(422, NOT_SUPPORTED)
    return out


def _store(
    conn: Any,
    owner: str,
    tid: int,
    upload: Upload,
    pages: list[Page],
    chunks: list[tuple[int, str]],
    vectors: list[list[float]],
) -> TrainingFileOut:
    row = conn.execute(
        "INSERT INTO training_files "
        "(owner, training_id, file_name, pages, chunk_count, created_at) "
        "VALUES (%s, %s, %s, %s, %s, clock_timestamp()) "
        "RETURNING id, training_id, file_name, pages, created_at",
        (owner, tid, upload.name, len(pages), len(chunks)),
    ).fetchone()
    for i, ((page, text), vec) in enumerate(zip(chunks, vectors, strict=True)):
        conn.execute(
            "INSERT INTO teacher_passages "
            "(owner, training_id, file_id, file_name, chunk_index, page, text, embedding) "
            "VALUES (%s, %s, %s, %s, %s, %s, %s, %s::vector)",
            (owner, tid, row["id"], upload.name, i, page, text, str(vec)),
        )
    return _out(row)


def process(
    conn: Any, owner: str, tid: int, uploads: list[Upload], red: Red, embedder: QueryEmbedder
) -> list[TrainingFileOut]:
    """Check, extract, redact, chunk, embed and store every file; all or nothing."""
    kinds = [sniff(u.name, u.data) for u in uploads]  # type + content, before any parsing
    have = conn.execute(
        "SELECT count(*) AS n FROM training_files WHERE owner = %s AND training_id = %s",
        (owner, tid),
    ).fetchone()
    if int(have["n"]) + len(uploads) > MAX_FILES_PER_TRAINING:
        raise HTTPException(422, TOO_MANY)
    saved: list[TrainingFileOut] = []
    with conn.transaction():  # a savepoint: any failure leaves no partial records
        for upload, kind in zip(uploads, kinds, strict=True):
            pages = extract(kind, upload.data)
            chunks = to_chunks(pages, red)
            vectors = embedder.embed_documents([t for _, t in chunks])
            saved.append(_store(conn, owner, tid, upload, pages, chunks, vectors))
    conn.commit()
    log.info("training_files outcome=stored files=%d", len(saved))  # counts only
    return saved


@router.post(
    "/{tid}/files",
    response_model=TrainingFileList,
    status_code=201,
    openapi_extra={
        "requestBody": {
            "required": True,
            "content": {
                "multipart/form-data": {
                    "schema": {
                        "type": "object",
                        "required": ["files"],
                        "properties": {
                            "files": {
                                "type": "array",
                                "items": {"type": "string", "format": "binary"},
                            }
                        },
                    }
                }
            },
        }
    },
)
async def upload_files(
    tid: int,
    request: Request,
    user: User,
    conn: Conn,
    red: Red,
    embedder: Annotated[QueryEmbedder, Depends(get_embedder)],
    limiter: Annotated[RateLimiter, Depends(upload_limiter)],
) -> TrainingFileList:
    _own_training(conn, user, tid)  # another teacher's training is a 404 before any file is read
    uploads = await _read_files(request)
    if not all(limiter.allow(user) for _ in uploads):
        raise HTTPException(429, SLOW_DOWN)
    saved = await run_in_threadpool(process, conn, user, tid, uploads, red, embedder)
    return TrainingFileList(items=saved)
