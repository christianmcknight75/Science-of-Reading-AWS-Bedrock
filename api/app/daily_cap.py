"""Per-UTC-day model call counter, stored in the database (one row per day).

Schema (applied by the CDK migration or manually with init_schema()):
    CREATE TABLE IF NOT EXISTS daily_model_calls (
        day  DATE    PRIMARY KEY,
        calls INTEGER NOT NULL DEFAULT 0
    );

Atomic upsert: Postgres executes the INSERT and ON CONFLICT DO UPDATE atomically,
so concurrent requests cannot both see "below cap" and both proceed.
"""

from __future__ import annotations

from typing import Any

import psycopg

from .llm import DailyCapReached


def init_schema(conn: psycopg.Connection[Any]) -> None:
    """Create the table if it does not exist. Called at startup."""
    conn.execute(
        """CREATE TABLE IF NOT EXISTS daily_model_calls (
               day   DATE    PRIMARY KEY,
               calls INTEGER NOT NULL DEFAULT 0
           )"""
    )
    conn.commit()


class DatabaseDailyCallCap:
    """Model call cap backed by one row per UTC day in `daily_model_calls`."""

    def check(self, conn: psycopg.Connection[Any], cap: int) -> None:
        """Raise DailyCapReached if today's count is already at or above cap."""
        row = conn.execute(
            "SELECT calls FROM daily_model_calls WHERE day = (now() AT TIME ZONE 'UTC')::date"
        ).fetchone()
        if row is not None and int(row["calls"]) >= cap:
            raise DailyCapReached("daily model call cap reached")

    def take(self, conn: psycopg.Connection[Any], cap: int) -> None:
        """Atomically increment today's count. Raise DailyCapReached if cap was already reached."""
        if cap < 1:
            raise DailyCapReached("daily model call cap reached")
        row = conn.execute(
            """INSERT INTO daily_model_calls (day, calls)
               VALUES ((now() AT TIME ZONE 'UTC')::date, 1)
               ON CONFLICT (day) DO UPDATE
                   SET calls = daily_model_calls.calls + 1
                   WHERE daily_model_calls.calls < %s
               RETURNING calls""",
            (cap,),
        ).fetchone()
        conn.commit()
        if row is None:
            raise DailyCapReached("daily model call cap reached")

    def today(self, conn: psycopg.Connection[Any]) -> int:
        """Current call count for today (0 if no row yet)."""
        row = conn.execute(
            "SELECT calls FROM daily_model_calls WHERE day = (now() AT TIME ZONE 'UTC')::date"
        ).fetchone()
        return int(row["calls"]) if row is not None else 0


DB_CALL_CAP = DatabaseDailyCallCap()
