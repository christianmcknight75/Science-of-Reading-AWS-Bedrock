"""The operator command that adds accounts (python -m app.ops create-user)."""

from __future__ import annotations

from typing import Any

import psycopg
import pytest

from app import ops
from tests.dbfix import db  # noqa: F401  (fixture)


class _Borrowed:
    """Lends the rolled-back test connection to code that opens its own."""

    def __init__(self, conn: Any) -> None:
        self._conn = conn

    def __enter__(self) -> Any:
        return self._conn

    def __exit__(self, *exc: object) -> None:
        return None


def _role(db: Any, email: str) -> dict[str, Any] | None:
    row: dict[str, Any] | None = db.execute(
        "SELECT role, status, must_change_password FROM users WHERE email = %s", (email,)
    ).fetchone()
    return row


def test_create_user_makes_a_teacher_and_never_changes_an_existing_role(
    db: Any, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(psycopg, "connect", lambda *a, **k: _Borrowed(db))
    assert (
        ops.main(
            [
                "create-user",
                "--email",
                "New.Teacher@Example.org",
                "--name",
                "N T",
                "--district",
                "Example District",
            ]
        )
        == 0
    )
    row = _role(db, "new.teacher@example.org")
    assert row is not None and row["role"] == "teacher" and row["status"] == "active"

    # Running it again for an existing admin leaves them an admin.
    assert (
        ops.main(
            [
                "create-admin",
                "--email",
                "boss@example.org",
                "--name",
                "B",
                "--district",
                "Example District",
            ]
        )
        == 0
    )
    assert (
        ops.main(
            [
                "create-user",
                "--email",
                "boss@example.org",
                "--name",
                "B",
                "--district",
                "Example District",
            ]
        )
        == 0
    )
    row = _role(db, "boss@example.org")
    assert row is not None and row["role"] == "admin"
