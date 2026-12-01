"""a teacher's own lesson plan template: the headings it holds, and the file only if it is clean

Revision ID: 0016
Revises: 0015
"""

from alembic import op

revision = "0016"
down_revision = "0015"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.execute(
        """
        CREATE TABLE teacher_templates (
            id          bigserial PRIMARY KEY,
            owner       text NOT NULL,
            name        text NOT NULL CHECK (length(name) <= 80),
            structure   jsonb NOT NULL,
            file_stored boolean NOT NULL DEFAULT false,
            file        bytea,                -- only when every line passed the name check
            created_at  timestamptz NOT NULL DEFAULT now(),
            CHECK (file_stored = (file IS NOT NULL))
        )
        """
    )
    op.execute("CREATE INDEX teacher_templates_owner_idx ON teacher_templates (owner)")


def downgrade() -> None:
    op.execute("DROP TABLE IF EXISTS teacher_templates")
