"""POST /api/speech: a natural voice for "Listen to this answer" (Amazon Polly).

Takes text the app itself produced (an answer), checks it for names, and returns MP3 audio.
The text becomes SSML with a short pause between sentences, citation markers like [1] left out,
and the letter groups "sh", "ch", "th", "ng" read as the sound rather than the letters.
Audio is cached by a hash of the text, so the same answer is only paid for once. A separate daily
cap on characters keeps the cost bounded. Only character counts are logged, never the text.
"""

from __future__ import annotations

import hashlib
import logging
import re
from functools import lru_cache
from html import escape
from typing import Annotated, Any, Protocol

import psycopg
from fastapi import APIRouter, Depends, HTTPException, Response
from pydantic import BaseModel, Field, field_validator

from .auth import require_user
from .config import Settings, get_settings
from .qa import conn_dep, get_redact
from .ratelimit import RateLimiter
from .redact import Redactor

log = logging.getLogger("app.speech")
router = APIRouter(prefix="/api")

# Teacher-facing voice choices. All three are Polly generative voices that also have a neural
# version (checked with `aws polly describe-voices`, 2026-12-01).
VOICES: dict[str, str] = {
    "Ruth": "warm, calm",
    "Joanna": "clear, friendly",
    "Matthew": "steady, low",
}
DEFAULT_VOICE = "Ruth"
MAX_CHARS = 3000  # Polly's limit for one request
PAUSE_MS = 350

_CITATION = re.compile(r"\s*\[\s*\d+(?:\s*[,–-]\s*\d+)*\s*\]")
_SENTENCE = re.compile(r"(?<=[.!?])\s+(?=[\"“'(]?[A-Z0-9])|\n+")
# Standalone letter groups only ("the sh digraph", "/sh/"), never inside a word like "ship".
_SOUNDS = {"sh": "ʃ", "ch": "tʃ", "th": "θ", "ng": "ŋ"}
_SOUND = re.compile(r"(?<![\w])(/?)(sh|ch|th|ng)(/?)(?![\w])", re.I)


def strip_citations(text: str) -> str:
    return _CITATION.sub("", text)


def _sounds(sentence: str) -> str:
    """XML-escape a sentence and wrap standalone sound spellings in an IPA phoneme tag."""
    out: list[str] = []
    pos = 0
    for m in _SOUND.finditer(sentence):
        out.append(escape(sentence[pos : m.start()], quote=False))
        ipa = _SOUNDS[m.group(2).lower()]
        out.append(
            f'<phoneme alphabet="ipa" ph="{ipa}">{escape(m.group(2), quote=False)}</phoneme>'
        )
        pos = m.end()
    out.append(escape(sentence[pos:], quote=False))
    return "".join(out)


def to_ssml(text: str, *, with_sounds: bool = True) -> str:
    """SSML for the answer text: a sentence per <s>, a short break between, no citation markers."""
    clean = " ".join(strip_citations(text).split()) if "\n" not in text else strip_citations(text)
    sentences = [" ".join(p.split()) for p in _SENTENCE.split(clean)]
    parts = [p for p in sentences if p]
    fmt = _sounds if with_sounds else (lambda s: escape(s, quote=False))
    body = f'<break time="{PAUSE_MS}ms"/>'.join(f"<s>{fmt(p)}</s>" for p in parts)
    return f"<speak>{body}</speak>"


# Phonics notation such as /t/ in "/c/ /a/ /t/": the privacy filter reads a lone /t/ as a person.
_SLASHED_SOUND = re.compile(r"(?<![\w/])/[A-Za-z]{1,3}/(?![\w/])")


def privacy_view(text: str) -> str:
    """The text as the privacy filter should see it: sound markers like /t/ left out (they hold no
    personal data, and the filter can read strings of single letters as a name). Only the check uses
    this; the text sent to the voice is unchanged, and real names still fail."""
    return _SLASHED_SOUND.sub("", text)


def clean_for_speech(text: str) -> str:
    """The text that is spoken and hashed: citation markers out, spaces tidy."""
    return " ".join(strip_citations(text).split())


# ------------------------------------------------------------------ cache + daily cap (database)
class SpeechStore(Protocol):
    def get(self, text_hash: str, voice: str) -> bytes | None: ...
    def put(self, text_hash: str, voice: str, mp3: bytes, chars: int) -> None: ...
    def take_chars(self, chars: int, cap: int) -> bool:
        """Count the characters against today's cap. False (and nothing counted) if over."""
        ...


class DbSpeechStore:
    def __init__(self, conn: psycopg.Connection[Any]) -> None:
        self._c = conn

    def get(self, text_hash: str, voice: str) -> bytes | None:
        row = self._c.execute(
            "SELECT mp3 FROM speech_cache WHERE text_hash = %s AND voice = %s", (text_hash, voice)
        ).fetchone()
        return bytes(row["mp3"]) if row else None

    def put(self, text_hash: str, voice: str, mp3: bytes, chars: int) -> None:
        self._c.execute("DELETE FROM speech_cache WHERE created_at < now() - interval '30 days'")
        self._c.execute(
            """INSERT INTO speech_cache (text_hash, voice, mp3, chars) VALUES (%s, %s, %s, %s)
               ON CONFLICT (text_hash, voice) DO NOTHING""",
            (text_hash, voice, mp3, chars),
        )
        self._c.commit()

    def take_chars(self, chars: int, cap: int) -> bool:
        row = self._c.execute(
            """INSERT INTO daily_speech_chars (day, chars, requests) VALUES (CURRENT_DATE, %s, 1)
               ON CONFLICT (day) DO UPDATE
                   SET chars = daily_speech_chars.chars + EXCLUDED.chars,
                       requests = daily_speech_chars.requests + 1
                   WHERE daily_speech_chars.chars + EXCLUDED.chars <= %s
               RETURNING chars""",
            (chars, cap),
        ).fetchone()
        self._c.commit()
        return row is not None and chars <= cap


def get_store(conn: Annotated[psycopg.Connection[Any], Depends(conn_dep)]) -> SpeechStore:
    return DbSpeechStore(conn)


# ------------------------------------------------------------------ Polly
class Polly(Protocol):
    def synthesize_speech(self, **kwargs: Any) -> dict[str, Any]: ...


def get_polly(s: Annotated[Settings, Depends(get_settings)]) -> Polly:
    import boto3

    session = boto3.Session(profile_name=s.aws_profile or None, region_name=s.polly_region)
    return session.client("polly")  # type: ignore[no-any-return]


@lru_cache(maxsize=1)
def _limiter(per_minute: int) -> RateLimiter:
    return RateLimiter(per_minute)


def _engines(s: Settings) -> list[str]:
    return [e.strip() for e in s.polly_engines.split(",") if e.strip()]


def synthesize(polly: Polly, text: str, voice: str, engines: list[str]) -> tuple[bytes, str]:
    """MP3 bytes and the engine that worked: generative first, then neural.

    A rejected SSML tag (InvalidSsml) retries the same engine with plain sentences and pauses;
    any other refusal (voice or engine not available) moves on to the next engine."""
    from botocore.exceptions import BotoCoreError, ClientError

    last: Exception | None = None
    for engine in engines:
        for with_sounds in (True, False):
            try:
                r = polly.synthesize_speech(
                    Text=to_ssml(text, with_sounds=with_sounds),
                    TextType="ssml",
                    OutputFormat="mp3",
                    VoiceId=voice,
                    Engine=engine,
                    LanguageCode="en-US",
                )
                return r["AudioStream"].read(), engine
            except ClientError as exc:
                last = exc
                code = exc.response.get("Error", {}).get("Code", "")
                if code == "InvalidSsmlException" and with_sounds:
                    continue
                break
            except BotoCoreError as exc:
                last = exc
                break
    raise HTTPException(503, "The natural voice is not available right now.") from last


class SpeechIn(BaseModel):
    text: str = Field(min_length=1, max_length=MAX_CHARS)
    voice: str = DEFAULT_VOICE

    @field_validator("voice")
    @classmethod
    def _known(cls, v: str) -> str:
        if v not in VOICES:
            raise ValueError("Pick one of the listed voices.")
        return v


@router.post(
    "/speech",
    response_class=Response,
    responses={200: {"content": {"audio/mpeg": {}}, "description": "MP3 audio"}},
)
def speech(
    body: SpeechIn,
    user: Annotated[str, Depends(require_user)],
    s: Annotated[Settings, Depends(get_settings)],
    store: Annotated[SpeechStore, Depends(get_store)],
    redactor: Annotated[Redactor, Depends(get_redact)],
    polly: Annotated[Polly, Depends(get_polly)],
) -> Response:
    if not s.speech_enabled or s.llm_mode == "fake":  # practice mode never calls AWS
        raise HTTPException(503, "The natural voice is not available right now.")
    if not _limiter(s.speech_rate_per_minute).allow(user):
        raise HTTPException(429, "Please wait a moment before listening again.")
    text = clean_for_speech(body.text)
    if not text:
        raise HTTPException(422, "There is nothing to read aloud.")
    checked = privacy_view(text)
    if redactor.redact(checked) != checked:  # only app-written, name-free text is ever sent out
        raise HTTPException(422, "This text can't be read with the natural voice.")
    digest = hashlib.sha256(text.encode()).hexdigest()
    headers = {"Cache-Control": "private, max-age=86400"}
    cached = store.get(digest, body.voice)
    if cached is not None:
        log.info("speech chars=%d cached=yes", len(text))
        return Response(cached, media_type="audio/mpeg", headers=headers)
    if not store.take_chars(len(text), s.daily_speech_char_cap):
        log.info("speech chars=%d cap=reached", len(text))
        raise HTTPException(503, "The natural voice has reached its limit for today.")
    mp3, engine = synthesize(polly, text, body.voice, _engines(s))
    store.put(digest, body.voice, mp3, len(text))
    log.info("speech chars=%d cached=no engine=%s", len(text), engine)
    return Response(mp3, media_type="audio/mpeg", headers=headers)
