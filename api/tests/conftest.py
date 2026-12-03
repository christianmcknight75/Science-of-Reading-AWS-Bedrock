"""Test-wide guard: the database-backed daily cap must never leak from one test to the next."""

from __future__ import annotations

from collections.abc import Iterator

import psycopg
import pytest

from app.config import Settings


def _reset_today() -> None:
    """Delete today's row in daily_model_calls. Silent when there is no database or table."""
    try:
        with psycopg.connect(Settings().database_url, connect_timeout=2) as conn:
            conn.execute(
                "DELETE FROM daily_model_calls WHERE day = (now() AT TIME ZONE 'UTC')::date"
            )
    except (psycopg.OperationalError, psycopg.errors.UndefinedTable):
        return


@pytest.fixture(autouse=True)
def _daily_cap_starts_at_zero() -> Iterator[None]:
    _reset_today()
    yield
    _reset_today()
