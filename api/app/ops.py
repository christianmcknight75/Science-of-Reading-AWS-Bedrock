"""One-off operations run as ECS tasks inside the VPC (the database has no public address).

  python -m app.ops library-import s3://<bucket>/imports/library.sql
  python -m app.ops create-admin --email E --name N --district D
  python -m app.ops set-password --email E --password-hash 'scrypt$...'  (forces a change)

None of them prints secrets. The library file is licensed source text: it lives in a private
S3 bucket, never in git or in the container image.
"""

from __future__ import annotations

import argparse
import subprocess
import sys
import tempfile
from pathlib import Path

import boto3
import psycopg
from psycopg.rows import dict_row

from .accounts import _norm_email
from .config import get_settings

UPSERT_SQL = Path(__file__).resolve().parent.parent / "scripts" / "library_upsert.sql"


def _psql(url: str, *args: str) -> None:
    # fixed command; only the database URL and our own file paths are passed
    subprocess.run(["psql", url, "-v", "ON_ERROR_STOP=1", "-q", *args], check=True)  # noqa: S603, S607


def library_import(s3_uri: str) -> int:
    bucket, _, key = s3_uri.removeprefix("s3://").partition("/")
    url = get_settings().database_url
    with tempfile.TemporaryDirectory() as tmp:
        dump = Path(tmp) / "library.sql"
        boto3.client("s3").download_file(bucket, key, str(dump))
        _psql(url, "-c", "DROP SCHEMA IF EXISTS library_export CASCADE")
        _psql(url, "-f", str(dump))
        _psql(url, "-f", str(UPSERT_SQL))
    return 0


def create_user(
    email: str, name: str, district: str, role: str = "admin", cognito_sub: str | None = None
) -> int:
    """Adds (or re-activates) an account. Set the password with `set-password`.

    An existing account keeps its role, so running this for a teacher can never demote or
    promote anyone; the admin form of the command still makes the person an admin."""
    if role not in ("teacher", "admin"):
        print("role must be teacher or admin", file=sys.stderr)
        return 2
    with psycopg.connect(get_settings().database_url, row_factory=dict_row) as conn:
        row = conn.execute(
            """INSERT INTO users (name, email, district, role, status, cognito_sub)
               VALUES (%s, %s, %s, %s, 'active', %s)
               ON CONFLICT (email) DO UPDATE SET status = 'active',
                 role = CASE WHEN EXCLUDED.role = 'admin' THEN 'admin' ELSE users.role END,
                 cognito_sub = COALESCE(EXCLUDED.cognito_sub, users.cognito_sub)
               RETURNING user_id::text AS user_id, role""",
            (name.strip(), _norm_email(email), district.strip(), role, cognito_sub),
        ).fetchone()
    print(f"{row['role'] if row else role} ready: user_id={row['user_id'] if row else '?'}")
    return 0


def create_admin(email: str, name: str, district: str, cognito_sub: str | None = None) -> int:
    return create_user(email, name, district, "admin", cognito_sub)


def set_password(email: str, password_hash: str, must_change: bool) -> int:
    """Sets a password from a precomputed scrypt hash, so the password itself never appears in the
    task command, the ECS API or CloudTrail. With must_change the person has to choose a new one at
    the next sign-in. Also clears any unused invite (existing tokens expire within 60 minutes)."""
    if password_hash.count("$") != 5 or not password_hash.startswith("scrypt$"):
        print("not a scrypt hash from app.accounts.hash_password", file=sys.stderr)
        return 2
    with psycopg.connect(get_settings().database_url, row_factory=dict_row) as conn:
        row = conn.execute(
            """UPDATE users SET password_hash = %s, must_change_password = %s,
                      invite_hash = NULL, invite_expires_at = NULL
               WHERE email = %s RETURNING user_id::text AS user_id""",
            (password_hash, must_change, _norm_email(email)),
        ).fetchone()
    if row is None:
        print("no such user", file=sys.stderr)
        return 1
    print(f"password set for user_id={row['user_id']} (must change at next sign-in: {must_change})")
    return 0


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(prog="python -m app.ops")
    sub = ap.add_subparsers(dest="cmd", required=True)
    li = sub.add_parser("library-import")
    li.add_argument("s3_uri")
    ca = sub.add_parser("create-admin")
    for flag in ("--email", "--name", "--district"):
        ca.add_argument(flag, required=True)
    ca.add_argument("--cognito-sub", default=None)
    cu = sub.add_parser("create-user")
    for flag in ("--email", "--name", "--district"):
        cu.add_argument(flag, required=True)
    cu.add_argument("--role", choices=("teacher", "admin"), default="teacher")
    sp = sub.add_parser("set-password")
    sp.add_argument("--email", required=True)
    sp.add_argument("--password-hash", required=True)
    sp.add_argument("--keep-password", action="store_true", help="do not force a change")
    a = ap.parse_args(argv)
    if a.cmd == "library-import":
        return library_import(a.s3_uri)
    if a.cmd == "set-password":
        return set_password(a.email, a.password_hash, not a.keep_password)
    if a.cmd == "create-user":
        return create_user(a.email, a.name, a.district, a.role)
    return create_admin(a.email, a.name, a.district, a.cognito_sub)


if __name__ == "__main__":
    sys.exit(main())
