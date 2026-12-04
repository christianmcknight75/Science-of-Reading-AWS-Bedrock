"""PDF template extraction and privacy use synthetic content only."""

import pytest
from fastapi import HTTPException

from app.school_templates import extract_pdf
from tests.dbfix import Session, db, session  # noqa: F401
from tests.fakes import NameRedactor


def pdf_with_lines(lines: list[str]) -> bytes:
    stream = "BT /F1 16 Tf 50 750 Td " + " ".join(f"({line}) Tj 0 -30 Td" for line in lines) + " ET"
    objects = [
        b"<< /Type /Catalog /Pages 2 0 R >>",
        b"<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
        b"<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] "
        b"/Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>",
        b"<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>",
        f"<< /Length {len(stream)} >>\nstream\n{stream}\nendstream".encode(),
    ]
    result = bytearray(b"%PDF-1.4\n")
    offsets = []
    for i, obj in enumerate(objects, 1):
        offsets.append(len(result))
        result.extend(f"{i} 0 obj\n".encode() + obj + b"\nendobj\n")
    start = len(result)
    result.extend(f"xref\n0 {len(objects) + 1}\n0000000000 65535 f \n".encode())
    for offset in offsets:
        result.extend(f"{offset:010d} 00000 n \n".encode())
    result.extend(
        f"trailer << /Size {len(objects) + 1} /Root 1 0 R >>\nstartxref\n{start}\n%%EOF\n".encode()
    )
    return bytes(result)


def test_pdf_headings_and_full_text_privacy() -> None:
    red = NameRedactor()
    safe = pdf_with_lines(["Learning objectives:", "Instructional sequence:", "Assessment:"])
    assert extract_pdf(safe, red) == [
        "Learning objectives:",
        "Instructional sequence:",
        "Assessment:",
    ]
    unsafe = pdf_with_lines(["Learning objectives:", "Instructional sequence:", "Jamal needs help"])
    with pytest.raises(HTTPException, match="personal information"):
        extract_pdf(unsafe, red)


def test_scanned_or_invalid_pdf_is_refused() -> None:
    with pytest.raises(HTTPException, match="looks like a scan"):
        extract_pdf(pdf_with_lines([]), NameRedactor())
    with pytest.raises(HTTPException):
        extract_pdf(b"not a pdf", NameRedactor())


def test_pdf_upload_stores_only_safe_sections(session: Session, db: object) -> None:
    client = session.as_("teacher-a@school.example")
    data = pdf_with_lines(["Learning objectives:", "Instructional sequence:", "Assessment:"])
    response = client.post(
        "/api/templates", files={"file": ("sample.pdf", data, "application/pdf")}
    )
    assert response.status_code == 201, response.text
    assert response.json()["file_stored"] is False
    assert response.json()["sections_found"] == 3
    unsafe = pdf_with_lines(["Learning objectives:", "Instructional sequence:", "Jamal needs help"])
    response = client.post(
        "/api/templates", files={"file": ("unsafe.pdf", unsafe, "application/pdf")}
    )
    assert response.status_code == 422
