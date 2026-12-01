"""Idempotent demo seed for the showcase.

Creates one teacher account, one class, one saved lesson plan, and one saved answer.
Nothing here contains student names or student data.

Usage:
    cd api && AUTH_MODE=local uv run python -m app.demo_seed

Environment variables:
    DEMO_PASSWORD   password for the demo account (required, min 12 chars, never committed)
"""

from __future__ import annotations

import json
import os
import sys
from typing import Any

import psycopg
from psycopg.rows import dict_row

from .accounts import MIN_PASSWORD, hash_password
from .config import get_settings

DEMO_EMAIL = "demo@reading-helper.test"
DEMO_NAME = "Demo Teacher"
DEMO_DISTRICT = "Reading Helper Demo"
DEMO_GROUP_NAME = "Grade 1 reading group"


def run(conn: psycopg.Connection[dict[str, Any]], password: str) -> None:
    # --- teacher account -------------------------------------------------
    existing = conn.execute(
        "SELECT user_id::text AS user_id FROM users WHERE email = %s",
        (DEMO_EMAIL,),
    ).fetchone()

    if existing:
        user_id = existing["user_id"]
        conn.execute(
            "UPDATE users SET password_hash = %s WHERE user_id = %s::uuid",
            (hash_password(password), user_id),
        )
        print(f"demo account {DEMO_EMAIL} exists — password updated")
    else:
        row = conn.execute(
            """INSERT INTO users (name, email, district, role, status, password_hash)
               VALUES (%s, %s, %s, 'teacher', 'active', %s)
               RETURNING user_id::text AS user_id""",
            (DEMO_NAME, DEMO_EMAIL, DEMO_DISTRICT, hash_password(password)),
        ).fetchone()
        if row is None:
            raise RuntimeError("could not create demo account")
        user_id = row["user_id"]
        print(f"created demo account {DEMO_EMAIL} ({user_id})")

    # --- class -----------------------------------------------------------
    group_row = conn.execute(
        "SELECT id FROM groups WHERE owner = %s::uuid AND name = %s",
        (user_id, DEMO_GROUP_NAME),
    ).fetchone()

    if group_row:
        group_id = int(group_row["id"])
        print(f"demo class exists (id={group_id})")
    else:
        row2 = conn.execute(
            "INSERT INTO groups (owner, name, grade, color, focus_skills, readers, readers_few) "
            "VALUES (%s::uuid, %s, '1', 'sky', %s, NULL, false) RETURNING id",
            (user_id, DEMO_GROUP_NAME, ["sh digraph", "ch digraph", "th digraph"]),
        ).fetchone()
        if row2 is None:
            raise RuntimeError("could not create demo class")
        group_id = int(row2["id"])
        print(f"created demo class '{DEMO_GROUP_NAME}' (id={group_id})")

    # --- saved lesson plan -----------------------------------------------
    plan_row = conn.execute(
        "SELECT id FROM lesson_plans WHERE owner = %s::uuid AND title LIKE 'Consonant digraphs%%'",
        (user_id,),
    ).fetchone()

    if plan_row:
        print(f"demo lesson plan exists (id={plan_row['id']})")
    else:
        content: dict[str, Any] = {
            "sections": [
                {
                    "heading": "Learning objective",
                    "body": (
                        "Students will identify and pronounce the sh, ch, and th digraphs "
                        "in spoken and written words."
                    ),
                },
                {
                    "heading": "Introduction",
                    "body": (
                        "Review: sometimes two letters work together to make one sound. "
                        "Write sh, ch, th on the board."
                    ),
                },
                {
                    "heading": "Modeled practice (Say this)",
                    "body": (
                        "Say the sounds aloud: /sh/ as in 'ship', /ch/ as in 'chip', "
                        "/th/ as in 'this'. Students repeat after you."
                    ),
                },
                {
                    "heading": "Guided practice",
                    "body": (
                        "Show word cards. Students identify the digraph and read the word aloud. "
                        "Words: shop, chin, then."
                    ),
                },
                {
                    "heading": "Independent practice",
                    "body": "Students sort picture cards into three columns: sh, ch, th.",
                },
                {
                    "heading": "Closure",
                    "body": (
                        "Quick check: show 3 words, students hold up fingers — "
                        "1 for sh, 2 for ch, 3 for th."
                    ),
                },
            ],
            "adaptations": [],
            "evidence_label": "Very sure",
            "mixed": False,
            "research_says": [],
            "sources": [],
        }
        conn.execute(
            """INSERT INTO lesson_plans
               (owner, group_id, template_id, title, grade, skill,
                minutes, profiles, built_from, content, saved)
               VALUES (%s::uuid, %s, 'bda',
               'Consonant digraphs sh, ch, th — Grade 1',
               '1', 'consonant digraphs sh, ch, th',
               20, '{}', 'qa', %s::jsonb, true)""",
            (user_id, group_id, json.dumps(content)),
        )
        print("created demo lesson plan")

    # --- saved answer ----------------------------------------------------
    ans_row = conn.execute(
        "SELECT id FROM saved_items WHERE owner = %s::uuid AND kind = 'answer' "
        "AND title LIKE 'How do I teach the sh digraph%%'",
        (user_id,),
    ).fetchone()

    if ans_row:
        print(f"demo saved answer exists (id={ans_row['id']})")
    else:
        payload: dict[str, Any] = {
            "kind": "answer",
            "question": "How do I teach the sh digraph to first graders?",
            "evidence_label": "Fairly sure",
            "short_answer": (
                "Teach sh explicitly as two letters making one sound /sh/. "
                "Use word sorting and blending activities."
            ),
            "research_says": [],
            "idea_for_class": [
                {
                    "text": (
                        "Write 'sh' on the board. Say: 'These two letters make one sound: /sh/.'"
                    ),
                    "minutes": 2,
                },
                {
                    "text": "Have students blend sh words aloud: sh-i-p → ship.",
                    "minutes": 5,
                },
                {
                    "text": "Sort picture cards (ship, shop, shin) into 'sh' vs 'not sh' piles.",
                    "minutes": 5,
                },
            ],
            "sources": [],
            "disclaimer": "[Demo answer — not from live research.]",
        }
        conn.execute(
            "INSERT INTO saved_items (owner, kind, title, payload, grade) "
            "VALUES (%s::uuid, 'answer', %s, %s::jsonb, '1')",
            (user_id, "How do I teach the sh digraph to first graders?", json.dumps(payload)),
        )
        print("created demo saved answer")

    conn.commit()
    print("demo seed complete")


def main() -> int:
    password = os.environ.get("DEMO_PASSWORD", "")
    if len(password) < MIN_PASSWORD:
        print(
            f"Set DEMO_PASSWORD to at least {MIN_PASSWORD} characters "
            "(never commit it; it is only for local demo use).",
            file=sys.stderr,
        )
        return 1
    s = get_settings()
    with psycopg.connect(s.database_url, row_factory=dict_row) as conn:
        run(conn, password)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
