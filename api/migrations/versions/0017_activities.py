"""class activities (a game or routine built for a class) and their place in a class's history

Revision ID: 0017
Revises: 0016
"""

from alembic import op

revision = "0017"
down_revision = "0016"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.execute(
        """
        CREATE TABLE activities (
            id         bigserial PRIMARY KEY,
            owner      text NOT NULL,
            group_id   bigint REFERENCES groups(id) ON DELETE SET NULL,
            title      text NOT NULL CHECK (length(title) <= 120),
            payload    jsonb NOT NULL,
            created_at timestamptz NOT NULL DEFAULT now()
        )
        """
    )
    op.execute("CREATE INDEX activities_owner_idx ON activities (owner)")
    op.execute("ALTER TABLE group_items DROP CONSTRAINT group_items_item_type_check")
    op.execute(
        "ALTER TABLE group_items ADD CONSTRAINT group_items_item_type_check "
        "CHECK (item_type IN ('lesson_plan', 'story', 'answer', 'activity'))"
    )
    op.execute("ALTER TABLE activity_events ADD COLUMN ref_id bigint")


def downgrade() -> None:
    op.execute("ALTER TABLE activity_events DROP COLUMN ref_id")
    op.execute("DELETE FROM group_items WHERE item_type = 'activity'")
    op.execute("ALTER TABLE group_items DROP CONSTRAINT group_items_item_type_check")
    op.execute(
        "ALTER TABLE group_items ADD CONSTRAINT group_items_item_type_check "
        "CHECK (item_type IN ('lesson_plan', 'story', 'answer'))"
    )
    op.execute("DROP TABLE IF EXISTS activities")
