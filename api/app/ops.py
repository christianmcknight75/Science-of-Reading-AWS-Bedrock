"""One-off operations run as ECS tasks inside the VPC (the database has no public address).

  python -m app.ops library-import s3://<bucket>/imports/library.sql
  python -m app.ops create-admin --email E --name N --district D --cognito-sub SUB

Neither prints secrets. The library file is licensed source text: it lives in a private S3 bucket,
never in git or in the container image.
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


def create_admin(email: str, name: str, district: str, cognito_sub: str) -> int:
    """The Cognito user and its `admin` group exist already; this adds the app-side row."""
    with psycopg.connect(get_settings().database_url, row_factory=dict_row) as conn:
        row = conn.execute(
            """INSERT INTO users (name, email, district, role, status, cognito_sub)
               VALUES (%s, %s, %s, 'admin', 'active', %s)
               ON CONFLICT (email) DO UPDATE SET role = 'admin', status = 'active',
                 cognito_sub = EXCLUDED.cognito_sub
               RETURNING user_id::text AS user_id""",
            (name.strip(), _norm_email(email), district.strip(), cognito_sub),
        ).fetchone()
    print(f"admin ready: user_id={row['user_id'] if row else '?'}")
    return 0


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(prog="python -m app.ops")
    sub = ap.add_subparsers(dest="cmd", required=True)
    li = sub.add_parser("library-import")
    li.add_argument("s3_uri")
    ca = sub.add_parser("create-admin")
    for flag in ("--email", "--name", "--district", "--cognito-sub"):
        ca.add_argument(flag, required=True)
    a = ap.parse_args(argv)
    if a.cmd == "library-import":
        return library_import(a.s3_uri)
    return create_admin(a.email, a.name, a.district, a.cognito_sub)


if __name__ == "__main__":
    sys.exit(main())
