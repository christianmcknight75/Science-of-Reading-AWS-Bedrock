"""GET /api/library/updated: the footer date comes from the newest approved source."""

from __future__ import annotations

from collections.abc import Iterator
from datetime import UTC, datetime
from typing import Any

import pytest
from fastapi.testclient import TestClient

from app import qa
from app.main import app


class Conn:
    def __init__(self, approved_at: datetime | None) -> None:
        self.approved_at = approved_at

    def execute(self, sql: str, params: Any = None) -> Any:
        assert "max(approved_at)" in sql and "status = 'approved'" in sql
        row = {"d": self.approved_at}

        class Cur:
            def fetchone(self) -> dict[str, Any]:
                return row

        return Cur()


@pytest.fixture(autouse=True)
def _clean() -> Iterator[None]:
    yield
    app.dependency_overrides.clear()


def get(approved_at: datetime | None) -> Any:
    app.dependency_overrides[qa.conn_dep] = lambda: Conn(approved_at)
    return TestClient(app).get("/api/library/updated")  # no sign-in needed: it is only a date


def test_the_date_is_the_newest_approval() -> None:
    r = get(datetime(2026, 11, 20, 15, 30, tzinfo=UTC))
    assert r.status_code == 200 and r.json() == {"research_updated": "2026-11-20"}


def test_no_approved_sources_gives_no_date() -> None:
    assert get(None).json() == {"research_updated": None}
