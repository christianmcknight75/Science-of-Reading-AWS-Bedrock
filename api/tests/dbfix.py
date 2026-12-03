"""Shared database fixtures: a real local Postgres, everything rolled back after each test."""

from __future__ import annotations

from collections.abc import Iterator
from typing import Any

import psycopg
import pytest
from fastapi.testclient import TestClient

from app import qa
from app.auth import require_user
from app.config import Settings, get_settings
from app.main import app
from tests.fakes import FakeEmbedder, NameRedactor


class NoCommit:
    """Wraps a connection so endpoint `commit()` calls keep the test transaction open."""

    def __init__(self, conn: psycopg.Connection[Any]) -> None:
        self._conn = conn

    def commit(self) -> None:  # the fixture rolls everything back instead
        return None

    def __getattr__(self, name: str) -> Any:
        return getattr(self._conn, name)


@pytest.fixture
def db() -> Iterator[psycopg.Connection[Any]]:
    try:
        conn = psycopg.connect(
            Settings().database_url, connect_timeout=3, row_factory=psycopg.rows.dict_row
        )
    except psycopg.OperationalError:
        pytest.skip("local Postgres not running")
    try:
        conn.execute("SELECT 1 FROM lesson_plans LIMIT 1")
    except psycopg.errors.UndefinedTable:
        conn.close()
        pytest.skip("run `make migrate` first")
    yield conn
    conn.rollback()
    conn.close()


class Session:
    """A test client whose signed-in teacher can be switched."""

    def __init__(self, client: TestClient, who: dict[str, str]) -> None:
        self.client, self._who = client, who

    def as_(self, user: str) -> TestClient:
        self._who["u"] = user
        return self.client


@pytest.fixture
def session(db: psycopg.Connection[Any]) -> Iterator[Session]:
    who = {"u": "teacher-a@school.example"}
    s = Settings(auth_mode="dev", qa_enabled=True, rate_limit_per_minute=1000)
    app.dependency_overrides[get_settings] = lambda: s
    app.dependency_overrides[qa.conn_dep] = lambda: NoCommit(db)
    app.dependency_overrides[qa.get_redact] = lambda: NameRedactor()
    app.dependency_overrides[qa.get_embedder] = lambda: FakeEmbedder()
    app.dependency_overrides[require_user] = lambda: who["u"]
    qa._limiter.cache_clear()
    yield Session(TestClient(app), who)
    app.dependency_overrides.clear()
    qa._limiter.cache_clear()
