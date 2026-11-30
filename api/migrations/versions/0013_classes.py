"""classes: groups get a schedule label, a number of readers and supports to build in

A count below 3 is never stored (it could point at one child): the CHECK constraints refuse it,
and the API stores "a few" as a flag instead. Grades 4 and 5 are allowed by the database now so
that switching them on later (config/grades.yaml) needs no migration.

Revision ID: 0013
Revises: 0012
"""

from alembic import op

revision = "0013"
down_revision = "0012"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.execute(
        """
        ALTER TABLE groups
          ADD COLUMN schedule_label text CHECK (length(schedule_label) <= 40),
          ADD COLUMN readers integer CHECK (readers IS NULL OR readers >= 3),
          ADD COLUMN readers_few boolean NOT NULL DEFAULT false
        """
    )
    for t in ("groups", "lesson_plans"):
        op.execute(f"ALTER TABLE {t} DROP CONSTRAINT {t}_grade_check")
        op.execute(
            f"ALTER TABLE {t} ADD CONSTRAINT {t}_grade_check "
            "CHECK (grade IN ('K', '1', '2', '3', '4', '5'))"
        )
    op.execute(
        """
        CREATE TABLE group_supports (
            id        bigserial PRIMARY KEY,
            group_id  bigint NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
            label     text NOT NULL CHECK (length(label) BETWEEN 1 AND 40),
            count     integer CHECK (count IS NULL OR count >= 3),
            few       boolean NOT NULL DEFAULT false,
            position  integer NOT NULL DEFAULT 0,
            CHECK (NOT (few AND count IS NOT NULL))
        )
        """
    )


def downgrade() -> None:
    op.execute("DROP TABLE IF EXISTS group_supports")
    op.execute(
        "ALTER TABLE groups DROP COLUMN schedule_label, DROP COLUMN readers, "
        "DROP COLUMN readers_few"
    )
