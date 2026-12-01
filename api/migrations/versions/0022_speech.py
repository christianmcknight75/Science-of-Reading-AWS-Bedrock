"""Natural voice: audio cache (by text hash) and a daily character counter, separate from the model cap.

Revision ID: 0022
Revises: 0021
"""

from alembic import op

revision = "0022"
down_revision = "0021"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.execute(
        """CREATE TABLE IF NOT EXISTS speech_cache (
               text_hash  text NOT NULL,
               voice      text NOT NULL,
               mp3        bytea NOT NULL,
               chars      integer NOT NULL,
               created_at timestamptz NOT NULL DEFAULT now(),
               PRIMARY KEY (text_hash, voice)
           )"""
    )
    op.execute(
        """CREATE TABLE IF NOT EXISTS daily_speech_chars (
               day      date PRIMARY KEY,
               chars    integer NOT NULL DEFAULT 0,
               requests integer NOT NULL DEFAULT 0
           )"""
    )


def downgrade() -> None:
    op.execute("DROP TABLE IF EXISTS daily_speech_chars")
    op.execute("DROP TABLE IF EXISTS speech_cache")
