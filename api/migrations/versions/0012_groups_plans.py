"""group folders, saved items, lesson plans

A group is a set of kids a teacher works with (a class, a reading group, an intervention group).
Nothing here describes an individual child: no names, scores or assessment results.

Revision ID: 0012
Revises: 0011
"""

from alembic import op

revision = "0012"
down_revision = "0011"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.execute(
        """
        CREATE TABLE groups (
            id          bigserial PRIMARY KEY,
            owner       text NOT NULL,                       -- the teacher's account (username)
            name        text NOT NULL CHECK (length(name) BETWEEN 1 AND 60),
            grade       text NOT NULL CHECK (grade IN ('K', '1', '2', '3')),
            color       text NOT NULL,                       -- a colour key, validated by the API
            focus_skills text[] NOT NULL DEFAULT '{}',
            created_at  timestamptz NOT NULL DEFAULT now(),
            updated_at  timestamptz NOT NULL DEFAULT now()
        )
        """
    )
    op.execute("CREATE INDEX groups_owner_idx ON groups (owner)")
    op.execute(
        """
        CREATE TABLE group_skills (
            group_id    bigint NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
            skill_key   text NOT NULL,
            status      text NOT NULL CHECK (status IN ('taught', 'in_progress', 'not_yet')),
            updated_at  timestamptz NOT NULL DEFAULT now(),
            PRIMARY KEY (group_id, skill_key)
        )
        """
    )
    op.execute(
        """
        CREATE TABLE saved_items (
            id          bigserial PRIMARY KEY,
            owner       text NOT NULL,
            kind        text NOT NULL CHECK (kind IN ('story', 'answer')),
            title       text NOT NULL CHECK (length(title) <= 120),
            payload     jsonb NOT NULL,
            created_at  timestamptz NOT NULL DEFAULT now()
        )
        """
    )
    op.execute("CREATE INDEX saved_items_owner_idx ON saved_items (owner)")
    op.execute(
        """
        CREATE TABLE lesson_plans (
            id            bigserial PRIMARY KEY,
            owner         text NOT NULL,
            group_id      bigint REFERENCES groups(id) ON DELETE SET NULL,
            template_id   text NOT NULL,
            title         text NOT NULL CHECK (length(title) <= 120),
            grade         text NOT NULL CHECK (grade IN ('K', '1', '2', '3')),
            skill         text NOT NULL,
            standard_code text,
            minutes       integer NOT NULL,
            profiles      text[] NOT NULL DEFAULT '{}',
            built_from    text NOT NULL DEFAULT '',
            content       jsonb NOT NULL,                    -- sections, adaptations, research, sources
            saved         boolean NOT NULL DEFAULT false,    -- false = a draft nobody kept yet
            created_at    timestamptz NOT NULL DEFAULT now(),
            updated_at    timestamptz NOT NULL DEFAULT now()
        )
        """
    )
    op.execute("CREATE INDEX lesson_plans_owner_idx ON lesson_plans (owner)")
    op.execute(
        """
        CREATE TABLE group_items (
            id         bigserial PRIMARY KEY,
            group_id   bigint NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
            item_type  text NOT NULL CHECK (item_type IN ('lesson_plan', 'story', 'answer')),
            item_id    bigint NOT NULL,                      -- lesson_plans.id or saved_items.id
            used_on    date NOT NULL DEFAULT current_date,
            outcome    text CHECK (outcome IN ('worked', 'so_so', 'not_yet')),
            note       text CHECK (length(note) <= 200),     -- about the group, never a child
            created_at timestamptz NOT NULL DEFAULT now(),
            UNIQUE (group_id, item_type, item_id)
        )
        """
    )


def downgrade() -> None:
    for t in ("group_items", "lesson_plans", "saved_items", "group_skills", "groups"):
        op.execute(f"DROP TABLE IF EXISTS {t}")
