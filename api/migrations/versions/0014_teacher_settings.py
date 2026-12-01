"""teacher settings and profile (kept on the account, never about a student)

Revision ID: 0014
Revises: 0013
"""

from alembic import op

revision = "0014"
down_revision = "0013"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.execute(
        """
        CREATE TABLE teacher_settings (
            owner         text PRIMARY KEY,
            job_role      text CHECK (length(job_role) <= 60),
            grades        text[] NOT NULL DEFAULT '{}',
            details_done  boolean NOT NULL DEFAULT false,
            helper_saved  boolean NOT NULL DEFAULT false,
            helper_name   text NOT NULL DEFAULT 'Wren' CHECK (length(helper_name) BETWEEN 1 AND 20),
            helper_color  text NOT NULL DEFAULT 'midnight',
            answer_style  text NOT NULL DEFAULT 'straight'
                          CHECK (answer_style IN ('straight', 'explain', 'kid_friendly')),
            text_size     text NOT NULL DEFAULT 'medium'
                          CHECK (text_size IN ('small', 'medium', 'large', 'xlarge')),
            read_aloud    boolean NOT NULL DEFAULT false,
            high_contrast boolean NOT NULL DEFAULT false,
            language      text NOT NULL DEFAULT 'en' CHECK (language = 'en'),
            voice_input   boolean NOT NULL DEFAULT false,
            updated_at    timestamptz NOT NULL DEFAULT now()
        )
        """
    )


def downgrade() -> None:
    op.execute("DROP TABLE IF EXISTS teacher_settings")
