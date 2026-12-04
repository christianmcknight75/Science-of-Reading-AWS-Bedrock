"""Teachers' own training files: upload, redaction, owner scope, retrieval, evidence label."""

from __future__ import annotations

import io
import math
import re
from collections.abc import Iterator
from typing import Any

import pytest
from docx import Document
from pypdf import PdfWriter

from app import qa, retrieval, training_files
from app.config import Settings
from app.engine import Engine
from app.main import app
from app.ratelimit import RateLimiter
from app.schemas import AskRequest
from tests.dbfix import NoCommit, Session, db, session  # noqa: F401  (fixtures)
from tests.fakes import FakeLLM, NameRedactor, passage

A, B = "teacher-a@school.example", "teacher-b@school.example"

SH_TEXT = (
    "Teaching the sh digraph. Two letters, s and h, work together to make one sound, /sh/. "
    "Show the sh digraph on a card and say the /sh/ sound. Read ship, shell and fish with the "
    "sh digraph underlined. Ask children to tap the /sh/ sound in each word."
)
UNRELATED = (
    "Field trip permission slips are due Friday. The bus leaves at nine. Bring a packed lunch, "
    "a water bottle and a hat for the zoo visit with the whole grade."
)


STOP = {"the", "what", "how", "and", "with", "for", "that", "are", "was", "each"}


class WordEmbedder:
    """Deterministic bag-of-words vectors, so related text is really closer than unrelated text."""

    slot: dict[str, int] = {}

    def _vec(self, text: str) -> list[float]:
        v = [0.0] * 384
        for w in re.findall(r"[a-z]{3,}", text.lower()):
            if w in STOP:
                continue
            v[self.slot.setdefault(w, len(self.slot))] += 1.0  # one slot per word: no collisions
        n = math.sqrt(sum(x * x for x in v)) or 1.0
        return [x / n for x in v]

    def embed_query(self, text: str) -> list[float]:
        return self._vec(text)

    def embed_documents(self, texts: list[str]) -> list[list[float]]:
        return [self._vec(t) for t in texts]


@pytest.fixture
def api(session: Session) -> Iterator[Session]:
    app.dependency_overrides[qa.get_embedder] = lambda: WordEmbedder()
    limiter = RateLimiter(1000, window_s=3600.0)
    app.dependency_overrides[training_files.upload_limiter] = lambda: limiter
    yield session


def pdf_with_text(text: str) -> bytes:
    """A one-page PDF whose page really holds `text` (written by hand: no extra library)."""
    esc = text.replace("\\", "\\\\").replace("(", "\\(").replace(")", "\\)")
    stream = f"BT /F1 11 Tf 40 700 Td ({esc}) Tj ET".encode()
    objs = [
        b"<< /Type /Catalog /Pages 2 0 R >>",
        b"<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
        b"<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R "
        b"/Resources << /Font << /F1 5 0 R >> >> >>",
        b"<< /Length %d >>\nstream\n" % len(stream) + stream + b"\nendstream",
        b"<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
    ]
    out, offsets = bytearray(b"%PDF-1.4\n"), []
    for i, o in enumerate(objs, 1):
        offsets.append(len(out))
        out += b"%d 0 obj\n" % i + o + b"\nendobj\n"
    xref = len(out)
    out += b"xref\n0 %d\n0000000000 65535 f \n" % (len(objs) + 1)
    for off in offsets:
        out += b"%010d 00000 n \n" % off
    out += b"trailer\n<< /Size %d /Root 1 0 R >>\nstartxref\n%d\n%%%%EOF\n" % (len(objs) + 1, xref)
    return bytes(out)


def scanned_pdf() -> bytes:
    w = PdfWriter()
    w.add_blank_page(612, 792)  # a page with no text layer, like a scan
    buf = io.BytesIO()
    w.write(buf)
    return buf.getvalue()


def docx_with_text(text: str) -> bytes:
    d = Document()
    for para in text.split("\n"):
        d.add_paragraph(para)
    buf = io.BytesIO()
    d.save(buf)
    return buf.getvalue()


def add_training(c: Any, title: str = "Phonics PD") -> int:
    r = c.post(
        "/api/me/trainings",
        json={"title": title, "provider_kind": "district", "when_label": "Spring 2024"},
    )
    assert r.status_code == 201, r.text
    return int(r.json()["id"])


def upload(c: Any, tid: int, *files: tuple[str, bytes]) -> Any:
    return c.post(
        f"/api/me/trainings/{tid}/files",
        files=[("files", (name, data, "application/octet-stream")) for name, data in files],
    )


def passages_of(db: Any, owner: str) -> list[dict[str, Any]]:
    rows: list[dict[str, Any]] = db.execute(
        "SELECT * FROM teacher_passages WHERE owner = %s ORDER BY file_name, chunk_index", (owner,)
    ).fetchall()
    return rows


# ------------------------------------------------------------------ upload
def test_pdf_docx_and_txt_are_stored_as_text_chunks(api: Session, db: Any) -> None:
    c = api.as_(A)
    tid = add_training(c)
    r = upload(
        c,
        tid,
        ("slides.pdf", pdf_with_text(SH_TEXT)),
        ("handout.docx", docx_with_text(SH_TEXT)),
        ("notes.txt", SH_TEXT.encode()),
    )
    assert r.status_code == 201, r.text
    items = r.json()["items"]
    assert [i["file_name"] for i in items] == ["slides.pdf", "handout.docx", "notes.txt"]
    assert all(i["pages"] == 1 for i in items)
    assert "text, not the file" in r.json()["note"]
    rows = passages_of(db, A)
    assert {x["file_name"] for x in rows} == {"slides.pdf", "handout.docx", "notes.txt"}
    assert all("sh digraph" in x["text"] for x in rows)
    dims = db.execute(
        "SELECT DISTINCT vector_dims(embedding) AS d FROM teacher_passages"
    ).fetchall()
    assert [r["d"] for r in dims] == [384]
    listed = c.get("/api/me/trainings").json()["items"][0]["files"]
    assert [f["file_name"] for f in listed] == ["slides.pdf", "handout.docx", "notes.txt"]
    assert c.get(f"/api/me/trainings/{tid}/files").json()["items"][0]["file_name"] == "slides.pdf"
    stored = db.execute("SELECT * FROM training_files WHERE owner = %s", (A,)).fetchall()
    assert not any(isinstance(v, bytes | memoryview) for row in stored for v in row.values())


def test_text_is_redacted_before_it_is_stored(api: Session, db: Any) -> None:
    c = api.as_(A)
    tid = add_training(c)
    r = upload(c, tid, ("notes.txt", f"Jamal could not blend. {SH_TEXT}".encode()))
    assert r.status_code == 201
    text = " ".join(x["text"] for x in passages_of(db, A))
    assert "Jamal" not in text and "[PERSON]" in text


def test_a_scanned_pdf_is_rejected_with_a_clear_message(api: Session, db: Any) -> None:
    c = api.as_(A)
    tid = add_training(c)
    r = upload(c, tid, ("scan.pdf", scanned_pdf()))
    assert r.status_code == 422
    assert r.json()["detail"] == (
        "This PDF looks like a scan, so I can't read its text. "
        "Try the original file or a Word version."
    )
    assert passages_of(db, A) == []


def test_wrong_type_wrong_content_and_oversize_are_rejected(
    api: Session, db: Any, monkeypatch: pytest.MonkeyPatch
) -> None:
    c = api.as_(A)
    tid = add_training(c)
    for name, data in [
        ("macro.exe", b"MZ\x90\x00"),
        ("fake.pdf", b"this is not a pdf"),  # extension says pdf, content says no
        ("fake.docx", b"%PDF-1.4 hello"),
        ("binary.txt", b"abc\x00\x01\x02"),
        ("latin.txt", "caf\xe9 ".encode("latin-1") * 20),
    ]:
        assert upload(c, tid, (name, data)).status_code == 422, name
    monkeypatch.setattr(training_files, "MAX_BYTES", 1000)
    monkeypatch.setattr(training_files, "MAX_FORM_BYTES", 20_000)
    big = upload(c, tid, ("big.txt", b"a" * 2000))
    assert big.status_code == 422 and "10 MB" in big.json()["detail"]
    assert passages_of(db, A) == []


def test_at_most_five_files_per_training(api: Session) -> None:
    c = api.as_(A)
    tid = add_training(c)
    five = [(f"n{i}.txt", SH_TEXT.encode()) for i in range(5)]
    assert upload(c, tid, *five).status_code == 201
    r = upload(c, tid, ("sixth.txt", SH_TEXT.encode()))
    assert r.status_code == 422 and "up to 5 files" in r.json()["detail"]


def test_a_failure_leaves_no_partial_records(api: Session, db: Any) -> None:
    c = api.as_(A)
    tid = add_training(c)
    r = upload(c, tid, ("good.txt", SH_TEXT.encode()), ("scan.pdf", scanned_pdf()))
    assert r.status_code == 422
    assert passages_of(db, A) == []
    assert db.execute("SELECT count(*) AS n FROM training_files").fetchone()["n"] == 0


def test_uploads_are_rate_limited(api: Session) -> None:
    tight = RateLimiter(2, window_s=3600)
    app.dependency_overrides[training_files.upload_limiter] = lambda: tight
    c = api.as_(A)
    tid = add_training(c)
    assert upload(c, tid, ("a.txt", SH_TEXT.encode())).status_code == 201
    assert upload(c, tid, ("b.txt", SH_TEXT.encode())).status_code == 201
    assert upload(c, tid, ("c.txt", SH_TEXT.encode())).status_code == 429


def test_same_file_name_twice_can_be_removed_separately(api: Session, db: Any) -> None:
    c = api.as_(A)
    tid = add_training(c)
    r = upload(c, tid, ("notes.txt", SH_TEXT.encode()), ("notes.txt", UNRELATED.encode()))
    first, second = (i["id"] for i in r.json()["items"])
    assert first != second
    assert c.delete(f"/api/me/trainings/{tid}/files/{first}").status_code == 204
    rest = c.get(f"/api/me/trainings/{tid}/files").json()["items"]
    assert [f["id"] for f in rest] == [second]
    assert all("Field trip" in x["text"] for x in passages_of(db, A))


# ------------------------------------------------------------------ owner scope
def test_another_teacher_cannot_see_add_or_delete_files(api: Session, db: Any) -> None:
    tid = add_training(api.as_(A))
    fid = upload(api.as_(A), tid, ("notes.txt", SH_TEXT.encode())).json()["items"][0]["id"]
    b = api.as_(B)
    assert b.get(f"/api/me/trainings/{tid}/files").status_code == 404
    assert upload(b, tid, ("x.txt", SH_TEXT.encode())).status_code == 404
    assert b.delete(f"/api/me/trainings/{tid}/files/{fid}").status_code == 404
    assert b.get("/api/me/trainings").json()["items"] == []
    assert len(passages_of(db, A)) == 1
    vec = WordEmbedder().embed_query("how do I teach the sh digraph")
    mine = retrieval.search_teacher(db, A, "teach the sh digraph", vec, min_similarity=0.2)
    theirs = retrieval.search_teacher(db, B, "teach the sh digraph", vec, min_similarity=0.0)
    assert len(mine) == 1 and theirs == []


def test_deleting_a_file_or_a_training_deletes_its_passages(api: Session, db: Any) -> None:
    c = api.as_(A)
    tid = add_training(c)
    items = upload(c, tid, ("a.txt", SH_TEXT.encode()), ("b.txt", UNRELATED.encode()))
    fid = items.json()["items"][0]["id"]
    assert c.delete(f"/api/me/trainings/{tid}/files/{fid}").status_code == 204
    assert [x["file_name"] for x in passages_of(db, A)] == ["b.txt"]
    assert c.delete(f"/api/me/trainings/{tid}").status_code == 204
    assert passages_of(db, A) == []
    assert db.execute("SELECT count(*) AS n FROM training_files").fetchone()["n"] == 0


# ------------------------------------------------------------------ retrieval + answers
def _engine(db: Any, owner: str, llm: FakeLLM, *, min_similarity: float = 0.3) -> Engine:
    return Engine(
        NoCommit(db),  # type: ignore[arg-type]  # Engine.log() commits: keep the test open
        llm,
        WordEmbedder(),
        NameRedactor(),
        Settings(auth_mode="dev", min_similarity=min_similarity),
        owner=owner,
    )


def test_a_related_question_retrieves_the_teachers_passage_and_an_unrelated_one_does_not(
    api: Session, db: Any
) -> None:
    c = api.as_(A)
    tid = add_training(c, "Phonics PD")
    upload(c, tid, ("sh.txt", SH_TEXT.encode()), ("trip.txt", UNRELATED.encode()))
    emb = WordEmbedder()
    q = "How do I teach the sh digraph?"
    got = retrieval.search_teacher(db, A, q, emb.embed_query(q), min_similarity=0.2)
    assert [p.file_name for p in got] == ["sh.txt"]
    assert got[0].kind == "your_training"
    assert got[0].source_title == "From your training: Phonics PD"
    other = "What is the capital of France?"
    none = retrieval.search_teacher(db, A, other, emb.embed_query(other), min_similarity=0.3)
    assert none == []


def test_at_most_three_of_her_passages_are_used(api: Session, db: Any) -> None:
    tid = add_training(api.as_(A))
    upload(api.as_(A), tid, *[(f"n{i}.txt", SH_TEXT.encode()) for i in range(5)])
    q = "teach the sh digraph"
    got = retrieval.search_teacher(db, A, q, WordEmbedder().embed_query(q), min_similarity=0.1)
    assert len(got) == 3


def _answer_for(pids: list[str], quote: str) -> dict[str, Any]:
    return {
        "answerable": True,
        "claims": [{"text": "Teach sh as one sound.", "passage_ids": pids, "quote": quote}],
        "steps": [],
    }


def _research(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(
        retrieval, "search", lambda *a, **k: [passage(text="Teach students to blend sounds.")]
    )


def test_her_training_alone_never_raises_the_evidence_label(
    api: Session, db: Any, monkeypatch: pytest.MonkeyPatch
) -> None:
    c = api.as_(A)
    tid = add_training(c)
    upload(c, tid, ("sh.txt", SH_TEXT.encode()))
    _research(monkeypatch)
    mine = retrieval.search_teacher(
        db, A, "sh digraph", WordEmbedder().embed_query("sh digraph"), min_similarity=0.2
    )[0]
    llm = FakeLLM(_answer_for([mine.passage_id], "Two letters, s and h, work together"))
    res = _engine(db, A, llm).ask(AskRequest(question="How do I teach the sh digraph?"))
    assert res.kind == "answer"
    assert res.evidence_label == "Not sure yet"  # her training alone never raises it
    assert res.research_says[0].from_training is True
    src = res.sources[0]
    assert src.kind == "your_training" and src.url is None
    assert src.training_title == "Phonics PD" and src.file_name == "sh.txt"
    assert src.title == "From your training: Phonics PD"


def test_research_still_sets_the_label_when_her_training_is_also_cited(
    api: Session, db: Any, monkeypatch: pytest.MonkeyPatch
) -> None:
    c = api.as_(A)
    tid = add_training(c)
    upload(c, tid, ("sh.txt", SH_TEXT.encode()))
    _research(monkeypatch)
    mine = retrieval.search_teacher(
        db, A, "sh digraph", WordEmbedder().embed_query("sh digraph"), min_similarity=0.2
    )[0]
    answer = {
        "answerable": True,
        "claims": [
            {
                "text": "Blend sounds to read words.",
                "passage_ids": ["src_0011_p001"],
                "quote": "Teach students to blend sounds",
            },
            {
                "text": "Teach sh as one sound.",
                "passage_ids": [mine.passage_id],
                "quote": "Two letters, s and h, work together",
            },
        ],
        "steps": [],
    }
    res = _engine(db, A, FakeLLM(answer)).ask(AskRequest(question="How do I teach the sh digraph?"))
    assert res.evidence_label == "Very sure"  # the research passage (Strong practice guide)
    assert [x.from_training for x in res.research_says] == [False, True]
    assert {s.kind for s in res.sources} == {"research", "your_training"}


def test_her_text_is_sent_to_the_model_marked_as_training(
    api: Session, db: Any, monkeypatch: pytest.MonkeyPatch
) -> None:
    c = api.as_(A)
    upload(c, add_training(c), ("sh.txt", SH_TEXT.encode()))
    _research(monkeypatch)
    llm = FakeLLM(_answer_for(["src_0011_p001"], "Teach students to blend sounds"))
    _engine(db, A, llm).ask(AskRequest(question="How do I teach the sh digraph?"))
    sent = llm.calls[0]["user"]
    assert 'kind="your_training"' in sent and "sh digraph" in sent
    # someone else asking the same question never gets her passages
    llm_b = FakeLLM(_answer_for(["src_0011_p001"], "Teach students to blend sounds"))
    _engine(db, B, llm_b).ask(AskRequest(question="How do I teach the sh digraph?"))
    assert 'kind="your_training"' not in llm_b.calls[0]["user"]


def test_the_log_never_holds_her_training_wording(
    api: Session, db: Any, monkeypatch: pytest.MonkeyPatch
) -> None:
    c = api.as_(A)
    upload(c, add_training(c), ("sh.txt", SH_TEXT.encode()))
    _research(monkeypatch)
    mine = retrieval.search_teacher(
        db, A, "sh digraph", WordEmbedder().embed_query("sh digraph"), min_similarity=0.2
    )[0]
    llm = FakeLLM(_answer_for([mine.passage_id], "Two letters, s and h, work together"))
    res = _engine(db, A, llm).ask(AskRequest(question="How do I teach the sh digraph?"))
    row = db.execute("SELECT * FROM query_log WHERE id = %s", (res.query_id,)).fetchone()
    assert "Teach sh as one sound" not in row["answer"]
    assert not any(p.startswith("tp_") for p in row["passage_ids"])


def test_her_training_does_not_unlock_the_norms_gate(
    api: Session, db: Any, monkeypatch: pytest.MonkeyPatch
) -> None:
    c = api.as_(A)
    upload(
        c, add_training(c), ("norm.txt", b"Second graders should read 90 words per minute. " * 8)
    )
    _research(monkeypatch)  # the research passage states no number
    s = Settings(auth_mode="dev", min_similarity=0.2)
    llm = FakeLLM(_answer_for(["src_0011_p001"], "Teach students to blend sounds"))
    eng = Engine(
        NoCommit(db),  # type: ignore[arg-type]
        llm,
        WordEmbedder(),
        NameRedactor(),
        s,
        owner=A,
    )
    res = eng.ask(AskRequest(question="How many words per minute should second graders read?"))
    assert res.kind == "no_research"
