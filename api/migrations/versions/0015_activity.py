"""the teacher's own activity counts (questions asked, plans made, activities run)

Counts only. No question text, no names, nothing about a student. Only the teacher reads it:
no admin endpoint touches this table (tests/test_activity.py proves it).

Revision ID: 0015
Revises: 0014
"""

from alembic import op

revision = "0015"
down_revision = "0014"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.execute(
        """
        CREATE TABLE activity_events (
            id            bigserial PRIMARY KEY,
            owner         text NOT NULL,
            kind          text NOT NULL CHECK (kind IN ('question', 'plan', 'activity')),
            how           text CHECK (how IN ('drafted', 'checked', 'presented')),
            topics        text[] NOT NULL DEFAULT '{}',
            areas         text[] NOT NULL DEFAULT '{}',
            standard_code text,
            created_at    timestamptz NOT NULL DEFAULT now()
        )
        """
    )
    op.execute("CREATE INDEX activity_events_owner_idx ON activity_events (owner, created_at)")


def downgrade() -> None:
    op.execute("DROP TABLE IF EXISTS activity_events")
