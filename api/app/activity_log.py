"""Counting what a teacher did (kind, topics, areas, standard). No text is stored."""

from __future__ import annotations

import re
from typing import Any

import psycopg

# Topic label -> pattern on the redacted text; each topic belongs to one of four areas.
TOPICS: list[tuple[str, str, str]] = [
    ("Blending and decoding", "Phonics", r"blend|decod|sound out|cvc|segment"),
    ("Vowel teams", "Phonics", r"vowel team|\bai\b|\bay\b|\bee\b|\bea\b|\boa\b|digraph|silent e"),
    ("Letters and sounds", "Phonics", r"letter sound|letter name|phoneme|phonic|rhyme|syllable"),
    ("Fluency and rereading", "Fluency", r"fluen|reread|expression|reading rate|read aloud"),
    ("Vocabulary", "Vocabulary", r"vocabular|word meaning|new words"),
    ("Comprehension", "Comprehension", r"comprehen|retell|understand|inference|main idea"),
    ("Writing and spelling", "Phonics", r"spell|writing|encod"),
    ("Small groups", "", r"small group|tier|intervention|push-in|centers?\b"),
]
AREAS = ["Phonics", "Fluency", "Vocabulary", "Comprehension"]


def classify(text: str) -> tuple[list[str], list[str]]:
    """(topic labels, areas) found in already-redacted text. Plain rules, no model."""
    low = text.lower()
    topics = [t for t, _, pat in TOPICS if re.search(pat, low)]
    areas = sorted({a for t, a, _ in TOPICS if t in topics and a}, key=AREAS.index)
    return topics, areas


def record(
    conn: psycopg.Connection[dict[str, Any]],
    owner: str,
    kind: str,
    *,
    text: str = "",
    how: str | None = None,
    standard: str | None = None,
    ref_id: int | None = None,
) -> None:
    """Count one thing the teacher did. `text` is used only to pick topics and is not stored."""
    topics, areas = classify(text)
    conn.execute(
        "INSERT INTO activity_events (owner, kind, how, topics, areas, standard_code, ref_id) "
        "VALUES (%s, %s, %s, %s, %s, %s, %s)",
        (owner, kind, how, topics, areas, standard or None, ref_id),
    )
