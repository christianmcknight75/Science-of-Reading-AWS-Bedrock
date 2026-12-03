"""Sign-in on AWS: managed key, no dev fallback, forced password change, real client address."""

from __future__ import annotations

from collections.abc import Iterator
from pathlib import Path
from typing import Any

import psycopg
import pytest
from cryptography.hazmat.primitives import serialization
from cryptography.hazmat.primitives.asymmetric import rsa
from fastapi.testclient import TestClient

from app import accounts, auth
from app.config import Settings, get_settings
from app.db import get_conn
from app.main import app
from app.users import create_admin

EMAIL = "lead@district.example"
TEMP = "temporary password 123"  # noqa: S105
NEW = "a brand new password 456"  # noqa: S105


def _pem() -> bytes:
    key = rsa.generate_private_key(public_exponent=65537, key_size=2048)
    return key.private_bytes(
        serialization.Encoding.PEM,
        serialization.PrivateFormat.PKCS8,
        serialization.NoEncryption(),
    )


@pytest.fixture(autouse=True)
def _fresh_issuer_cache() -> Iterator[None]:
    auth._local_issuer.cache_clear()
    yield
    auth._local_issuer.cache_clear()


# ---------------------------------------------------------------- signing key (no database)
def test_signing_key_comes_from_the_secret_and_no_file_is_written(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    pem = _pem()
    monkeypatch.setattr(auth, "_read_key_secret", lambda secret_id, region: pem)
    s = Settings(
        auth_mode="local",
        auth_signing_key_secret_id="sor/auth-signing-key",
        auth_require_managed_key=True,
        dev_issuer_key_path=str(tmp_path / "dev.pem"),
    )
    auth.validate_startup(s)
    assert auth.local_issuer(s).kid == auth.LocalIssuer(pem=pem).kid
    assert not (tmp_path / "dev.pem").exists()  # never a generated or file key on AWS


def test_aws_refuses_to_start_without_the_managed_key(tmp_path: Path) -> None:
    s = Settings(
        auth_mode="local",
        auth_require_managed_key=True,
        dev_issuer_key_path=str(tmp_path / "k.pem"),
    )
    with pytest.raises(RuntimeError, match="refusing to use a dev or generated"):
        auth.validate_startup(s)
    assert not (tmp_path / "k.pem").exists()  # and it did not quietly create a dev key


def test_aws_refuses_dev_mode() -> None:
    with pytest.raises(RuntimeError, match="not allowed"):
        auth.validate_startup(Settings(auth_mode="dev", auth_require_managed_key=True))


def test_unreadable_or_bad_key_secret_stops_the_start_without_leaking(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    s = Settings(
        auth_mode="local",
        auth_signing_key_secret_id="sor/auth-signing-key",
        auth_require_managed_key=True,
    )

    def boom(secret_id: str, region: str) -> bytes:
        raise RuntimeError(
            "cannot read the sign-in key secret 'sor/auth-signing-key' (ClientError)"
        )

    monkeypatch.setattr(auth, "_read_key_secret", boom)
    with pytest.raises(RuntimeError, match="cannot read"):
        auth.validate_startup(s)

    auth._local_issuer.cache_clear()
    monkeypatch.setattr(auth, "_read_key_secret", lambda i, r: b"-----BEGIN NOT A KEY-----\nabc\n")
    with pytest.raises(Exception) as exc:  # noqa: PT011
        auth.validate_startup(s)
    assert "abc" not in str(exc.value)


def test_cognito_mode_does_not_need_a_signing_key() -> None:
    auth.validate_startup(Settings(auth_mode="cognito", auth_require_managed_key=True))


# ---------------------------------------------------------------- client address
@pytest.mark.parametrize(
    ("header", "peer", "hops", "expected"),
    [
        (None, "10.0.0.5", 1, "10.0.0.5"),  # no header: socket address
        ("203.0.113.9, 10.0.1.7", "10.0.0.5", 1, "203.0.113.9"),  # CloudFront + ALB
        ("6.6.6.6, 203.0.113.9, 10.0.1.7", "10.0.0.5", 1, "203.0.113.9"),  # spoofed prefix ignored
        ("203.0.113.9", "10.0.0.5", 1, "10.0.0.5"),  # too short to trust
        ("not-an-ip, 10.0.1.7", "10.0.0.5", 1, "10.0.0.5"),  # junk
        ("203.0.113.9, 10.0.1.7", "127.0.0.1", 0, "127.0.0.1"),  # local development
        ("2001:db8::1, 10.0.1.7", "10.0.0.5", 1, "2001:db8::1"),
    ],
)
def test_client_ip_trusts_only_the_proxies_we_run(
    header: str | None, peer: str, hops: int, expected: str
) -> None:
    assert accounts.client_ip(header, peer, hops) == expected


# ---------------------------------------------------------------- forced password change
@pytest.fixture
def db() -> Iterator[psycopg.Connection[Any]]:
    try:
        conn = psycopg.connect(Settings().database_url, row_factory=psycopg.rows.dict_row)
    except psycopg.OperationalError:
        pytest.skip("local Postgres not running")
    try:
        conn.execute("SELECT must_change_password FROM users LIMIT 1")
    except (psycopg.errors.UndefinedTable, psycopg.errors.UndefinedColumn):
        conn.close()
        pytest.skip("run `make migrate` first")
    yield conn
    conn.rollback()
    conn.close()


@pytest.fixture
def client(db: psycopg.Connection[Any], tmp_path: Path) -> Iterator[TestClient]:
    s = Settings(
        auth_mode="local", dev_issuer_key_path=str(tmp_path / "k.pem"), sign_in_max_failures=5
    )
    app.dependency_overrides[get_settings] = lambda: s
    app.dependency_overrides[get_conn] = lambda: db
    app.dependency_overrides[auth.auth_db] = lambda: auth.LazyDb(s.database_url, db)
    accounts.reset_limiters()
    create_admin(db, email=EMAIL, name="Lead Admin", district="Example District", password=TEMP)
    db.execute("UPDATE users SET must_change_password = true WHERE email = %s", (EMAIL,))
    yield TestClient(app)
    app.dependency_overrides.clear()
    accounts.reset_limiters()


def _sign_in(c: TestClient, password: str) -> Any:
    return c.post("/api/auth/sign-in", json={"email": EMAIL, "password": password})


def _h(token: str) -> dict[str, str]:
    return {"Authorization": f"Bearer {token}"}


def test_temporary_password_only_opens_the_change_password_door(client: TestClient) -> None:
    r = _sign_in(client, TEMP)
    assert r.status_code == 200 and r.json()["user"]["must_change_password"] is True
    h = _h(r.json()["access_token"])
    assert client.get("/api/auth/me", headers=h).json()["must_change_password"] is True
    for path in ("/api/me/settings", "/api/library/topics", "/api/admin/access-requests"):
        denied = client.get(path, headers=h)
        assert denied.status_code == 403, path
        assert "new password" in denied.json()["detail"]


def test_changing_the_password_clears_the_flag_and_swaps_the_token(client: TestClient) -> None:
    old = _h(_sign_in(client, TEMP).json()["access_token"])

    wrong = client.post(
        "/api/auth/change-password",
        json={"current_password": "not it at all!!", "new_password": NEW},
        headers=old,
    )
    assert wrong.status_code == 400  # not 401: the app must not think the session expired

    same = client.post(
        "/api/auth/change-password",
        json={"current_password": TEMP, "new_password": TEMP},
        headers=old,
    )
    assert same.status_code == 422
    short = client.post(
        "/api/auth/change-password",
        json={"current_password": TEMP, "new_password": "short"},
        headers=old,
    )
    assert short.status_code == 422

    ok = client.post(
        "/api/auth/change-password",
        json={"current_password": TEMP, "new_password": NEW},
        headers=old,
    )
    assert ok.status_code == 200, ok.text
    assert ok.json()["user"]["must_change_password"] is False
    new = _h(ok.json()["access_token"])

    assert client.get("/api/auth/me", headers=old).status_code == 401  # old token revoked
    assert client.get("/api/me/settings", headers=new).status_code == 200  # now fully open
    assert _sign_in(client, TEMP).status_code == 401
    again = _sign_in(client, NEW)
    assert again.status_code == 200 and again.json()["user"]["must_change_password"] is False


def test_wrong_current_passwords_lock_out_like_sign_in(client: TestClient) -> None:
    h = _h(_sign_in(client, TEMP).json()["access_token"])
    codes = [
        client.post(
            "/api/auth/change-password",
            json={"current_password": f"wrong guess number {i}", "new_password": NEW},
            headers=h,
        ).status_code
        for i in range(6)
    ]
    assert codes[:5] == [400] * 5 and codes[5] == 429
    assert _sign_in(client, TEMP).status_code == 429  # the same lockout covers sign-in
