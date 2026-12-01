"""daily_model_calls table: per-UTC-day counter for the daily model-call cap.

Replaces the per-process in-memory DailyCallCap with a database row so the cap works
correctly when the App Runner service is restarted or (later) scaled out.

Revision ID: 0021
Revises: 0020
"""

from alembic import op

revision = "0021"
down_revision = "0020"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.execute(
        """CREATE TABLE IF NOT EXISTS daily_model_calls (
               day   DATE    PRIMARY KEY,
               calls INTEGER NOT NULL DEFAULT 0
           )"""
    )


def downgrade() -> None:
    op.execute("DROP TABLE IF EXISTS daily_model_calls")
