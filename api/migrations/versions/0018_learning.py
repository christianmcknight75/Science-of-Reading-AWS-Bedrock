"""My learning: a grade on saved answers, and the teacher's own list of trainings

The trainings list is the teacher's own reference. It is not a record of PD credit and no
endpoint reports it to anyone.

Revision ID: 0018
Revises: 0017
"""

from alembic import op

revision = "0018"
down_revision = "0017"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.execute("ALTER TABLE saved_items ADD COLUMN grade text")
    op.execute(
        """
        CREATE TABLE my_trainings (
            id            bigserial PRIMARY KEY,
            owner         text NOT NULL,
            title         text NOT NULL CHECK (length(title) BETWEEN 1 AND 80),
            provider_kind text NOT NULL
                          CHECK (provider_kind IN ('state', 'district', 'school', 'online', 'other')),
            when_label    text NOT NULL CHECK (length(when_label) <= 20),
            created_at    timestamptz NOT NULL DEFAULT now()
        )
        """
    )
    op.execute("CREATE INDEX my_trainings_owner_idx ON my_trainings (owner)")


def downgrade() -> None:
    op.execute("DROP TABLE IF EXISTS my_trainings")
    op.execute("ALTER TABLE saved_items DROP COLUMN grade")
