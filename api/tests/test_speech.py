"""POST /api/speech with Polly mocked: SSML, citations, sounds, cache, caps, fallback, privacy."""

from __future__ import annotations

import io
import logging
from collections.abc import Iterator
from typing import Any

import pytest
from botocore.exceptions import ClientError
from fastapi.testclient import TestClient

from app import qa, speech
from app.config import Settings, get_settings
from app.main import app
from tests.dbfix import NoCommit, db  # noqa: F401  (fixture)
from tests.fakes import NameRedactor

TEXT = "Teach the sh digraph first [1]. Then blend it into words like ship [2, 3]."


class FakePolly:
    def __init__(self, fail: dict[str, str] | None = None, bad_ssml_once: bool = False) -> None:
        self.calls: list[dict[str, Any]] = []
        self.fail = fail or {}  # engine -> error code
        self.bad_ssml_once = bad_ssml_once

    def synthesize_speech(self, **kw: Any) -> dict[str, Any]:
        self.calls.append(kw)
        if kw["Engine"] in self.fail:
            raise ClientError(
                {"Error": {"Code": self.fail[kw["Engine"]], "Message": "no"}}, "SynthesizeSpeech"
            )
        if self.bad_ssml_once and "<phoneme" in kw["Text"]:
            raise ClientError(
                {"Error": {"Code": "InvalidSsmlException", "Message": "tag"}}, "SynthesizeSpeech"
            )
        return {"AudioStream": io.BytesIO(b"MP3-" + kw["Engine"].encode())}


class MemStore:
    def __init__(self, used: int = 0) -> None:
        self.audio: dict[tuple[str, str], bytes] = {}
        self.used = used

    def get(self, h: str, voice: str) -> bytes | None:
        return self.audio.get((h, voice))

    def put(self, h: str, voice: str, mp3: bytes, chars: int) -> None:
        self.audio[(h, voice)] = mp3

    def take_chars(self, chars: int, cap: int) -> bool:
        if self.used + chars > cap:
            return False
        self.used += chars
        return True


def make(polly: FakePolly, store: MemStore | None = None, **settings: Any) -> TestClient:
    s = Settings(**{"auth_mode": "dev", "llm_mode": "bedrock", **settings})
    app.dependency_overrides[get_settings] = lambda: s
    app.dependency_overrides[speech.get_polly] = lambda: polly
    the_store = store or MemStore()
    app.dependency_overrides[speech.get_store] = lambda: the_store
    app.dependency_overrides[qa.get_redact] = lambda: NameRedactor()
    speech._limiter.cache_clear()
    return TestClient(app)


@pytest.fixture(autouse=True)
def _clean() -> Iterator[None]:
    yield
    app.dependency_overrides.clear()
    speech._limiter.cache_clear()


# ---------------------------------------------------------------- SSML (pure functions)
def test_ssml_has_pauses_between_sentences_and_no_citation_markers() -> None:
    ssml = speech.to_ssml(TEXT)
    assert ssml.startswith("<speak><s>") and ssml.endswith("</s></speak>")
    assert '</s><break time="350ms"/><s>' in ssml
    assert "[1]" not in ssml and "[2, 3]" not in ssml and "[" not in ssml


def test_sh_is_read_as_the_sound_but_ship_is_left_alone() -> None:
    ssml = speech.to_ssml('The "sh" and /ch/ sounds, not ship or chip, or th.')
    assert '<phoneme alphabet="ipa" ph="ʃ">sh</phoneme>' in ssml
    assert '<phoneme alphabet="ipa" ph="tʃ">ch</phoneme>' in ssml
    assert ">ship<" not in ssml and "ship" in ssml and "chip" in ssml
    assert "<phoneme" not in speech.to_ssml("The ship is in a shop.")
    assert "<phoneme" not in speech.to_ssml("Teach sh.", with_sounds=False)


def test_ssml_escapes_markup_in_the_text() -> None:
    ssml = speech.to_ssml("Use <b>bold</b> & more.")
    assert "<b>" not in ssml and "&lt;b&gt;" in ssml and "&amp;" in ssml


# ---------------------------------------------------------------- endpoint
def test_returns_mp3_from_the_generative_voice_first() -> None:
    polly = FakePolly()
    r = make(polly).post("/api/speech", json={"text": TEXT, "voice": "Matthew"})
    assert r.status_code == 200 and r.headers["content-type"] == "audio/mpeg"
    assert r.content == b"MP3-generative"
    call = polly.calls[0]
    assert call["Engine"] == "generative" and call["VoiceId"] == "Matthew"
    assert call["TextType"] == "ssml" and call["OutputFormat"] == "mp3"
    assert "[1]" not in call["Text"]


def test_default_voice_is_ruth() -> None:
    polly = FakePolly()
    make(polly).post("/api/speech", json={"text": TEXT})
    assert polly.calls[0]["VoiceId"] == "Ruth"


def test_same_text_is_only_paid_for_once() -> None:
    polly, store = FakePolly(), MemStore()
    c = make(polly, store)
    a = c.post("/api/speech", json={"text": TEXT})
    b = c.post("/api/speech", json={"text": TEXT.replace("[1]", "[9]")})  # same spoken words
    assert a.content == b.content and len(polly.calls) == 1
    assert store.used == len(speech.clean_for_speech(TEXT))  # the hit cost nothing
    c.post("/api/speech", json={"text": TEXT, "voice": "Joanna"})  # another voice is another file
    assert len(polly.calls) == 2


def test_falls_back_to_neural_when_generative_is_refused() -> None:
    polly = FakePolly(fail={"generative": "ValidationException"})
    r = make(polly).post("/api/speech", json={"text": TEXT})
    assert r.status_code == 200 and r.content == b"MP3-neural"
    assert [c["Engine"] for c in polly.calls] == ["generative", "neural"]


def test_retries_without_sound_tags_when_ssml_is_rejected() -> None:
    polly = FakePolly(bad_ssml_once=True)
    r = make(polly).post("/api/speech", json={"text": "Teach sh first. Then blend."})
    assert r.status_code == 200 and r.content == b"MP3-generative"
    assert "<phoneme" in polly.calls[0]["Text"] and "<phoneme" not in polly.calls[1]["Text"]


def test_503_when_no_engine_works() -> None:
    polly = FakePolly(
        fail={"generative": "AccessDeniedException", "neural": "AccessDeniedException"}
    )
    r = make(polly).post("/api/speech", json={"text": TEXT})
    assert r.status_code == 503 and "natural voice" in r.json()["detail"]


def test_separate_daily_character_cap() -> None:
    polly = FakePolly()
    n = len(speech.clean_for_speech(TEXT))
    c = make(polly, MemStore(used=0), daily_speech_char_cap=n)
    assert c.post("/api/speech", json={"text": TEXT}).status_code == 200
    r = c.post("/api/speech", json={"text": TEXT + " More."})
    assert r.status_code == 503 and "limit for today" in r.json()["detail"]
    assert len(polly.calls) == 1  # nothing was sent once the cap was reached
    assert c.post("/api/speech", json={"text": TEXT}).status_code == 200  # cached: still free


def test_text_with_a_name_is_refused_and_never_sent() -> None:
    polly = FakePolly()
    r = make(polly).post("/api/speech", json={"text": "Jamal should practice sh."})
    assert r.status_code == 422 and not polly.calls


def test_sound_markers_are_plain_letters_for_the_privacy_check_only() -> None:
    from app.speech import privacy_view

    assert privacy_view("say /c/ /a/ /t/, then /sh/.") == "say   , then ."
    assert privacy_view("a/b and 1/2 and http://x/y/") == "a/b and 1/2 and http://x/y/"


def test_sound_notation_is_not_mistaken_for_a_name_but_names_still_are() -> None:
    from app.redact import get_redactor
    from app.speech import privacy_view

    redactor = get_redactor()
    ok = privacy_view("Say each sound (/c/ /a/ /t/), then blend /s/ /i/ /t/.")
    assert redactor.redact(ok) == ok  # "/t/" used to be read as a person
    named = privacy_view("Ask Maria Lopez about the /sh/ sound.")
    assert redactor.redact(named) != named


def test_validation_unknown_voice_empty_and_too_long() -> None:
    c = make(FakePolly())
    assert c.post("/api/speech", json={"text": TEXT, "voice": "Nope"}).status_code == 422
    assert c.post("/api/speech", json={"text": ""}).status_code == 422
    assert c.post("/api/speech", json={"text": "a" * 3001}).status_code == 422
    assert c.post("/api/speech", json={"text": " [1] "}).status_code == 422


def test_practice_mode_and_switch_off_never_call_polly() -> None:
    polly = FakePolly()
    assert make(polly, llm_mode="fake").post("/api/speech", json={"text": TEXT}).status_code == 503
    assert (
        make(polly, speech_enabled=False).post("/api/speech", json={"text": TEXT}).status_code
        == 503
    )
    assert not polly.calls


def test_rate_limit() -> None:
    c = make(FakePolly(), speech_rate_per_minute=1)
    assert c.post("/api/speech", json={"text": TEXT}).status_code == 200
    assert c.post("/api/speech", json={"text": "Another one."}).status_code == 429


def test_logs_character_counts_only(caplog: pytest.LogCaptureFixture) -> None:
    with caplog.at_level(logging.INFO, logger="app.speech"):
        make(FakePolly()).post("/api/speech", json={"text": TEXT})
    logged = " ".join(r.getMessage() for r in caplog.records)
    assert "chars=" in logged and "digraph" not in logged and "Teach" not in logged


# ---------------------------------------------------------------- the real SQL (local Postgres)
def test_db_store_cache_and_cap(db: Any) -> None:  # noqa: F811
    try:
        db.execute("SELECT 1 FROM speech_cache LIMIT 1")
    except Exception:
        db.rollback()
        pytest.skip("run `make migrate` first")
    store = speech.DbSpeechStore(NoCommit(db))  # type: ignore[arg-type]
    assert store.get("h", "Ruth") is None
    store.put("h", "Ruth", b"abc", 3)
    assert store.get("h", "Ruth") == b"abc" and store.get("h", "Joanna") is None
    db.execute("DELETE FROM daily_speech_chars WHERE day = CURRENT_DATE")
    assert store.take_chars(60, 100) and store.take_chars(40, 100)
    assert not store.take_chars(1, 100)  # over the cap: refused and not counted
    row = db.execute("SELECT chars FROM daily_speech_chars WHERE day = CURRENT_DATE").fetchone()
    assert row["chars"] == 100
    db.execute("DELETE FROM daily_speech_chars WHERE day = CURRENT_DATE")
    assert not store.take_chars(101, 100)  # a single request bigger than the cap
