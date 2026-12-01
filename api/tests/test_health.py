import pytest
from fastapi.testclient import TestClient

from app.main import app


def test_health_returns_200() -> None:
    r = TestClient(app).get("/health")
    assert r.status_code == 200


def test_health_has_expected_shape() -> None:
    body = TestClient(app).get("/health").json()
    assert body["status"] in ("ok", "degraded")
    assert body["db"] in ("ok", "error")
    assert isinstance(body["library"]["passages"], int)
    assert isinstance(body["library"]["ok"], bool)
    assert isinstance(body["models"]["generation"], str)
    assert isinstance(body["models"]["claim_check"], str)


def test_health_degraded_when_library_empty(monkeypatch: pytest.MonkeyPatch) -> None:
    """Library with 0 passages → status degraded (db may still be ok)."""
    import psycopg

    orig_connect = psycopg.connect

    class _FakeConn:
        def __enter__(self) -> "_FakeConn":
            return self

        def __exit__(self, *a: object) -> None:
            pass

        def execute(self, sql: str, params: object = None) -> object:
            class _FakeCursor:
                def fetchone(self_) -> dict[str, int]:
                    return {"n": 0}

            return _FakeCursor()

    monkeypatch.setattr(psycopg, "connect", lambda *a, **k: _FakeConn())
    body = TestClient(app).get("/health").json()
    assert body["status"] == "degraded"
    assert body["library"]["ok"] is False
    monkeypatch.setattr(psycopg, "connect", orig_connect)
