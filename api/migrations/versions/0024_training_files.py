"""Training files: a teacher's own uploaded training material, kept as redacted text chunks

Only the redacted text is stored (never the original file). Every row belongs to one owner and
is removed with its file or training. These tables are never joined into `retrievable_passages`,
the library export, evals or admin source review.

Revision ID: 0024
Revises: 0023
"""

from alembic import op

revision = "0024"
down_revision = "0023"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.execute(
        """
        CREATE TABLE training_files (
            id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
            owner       text NOT NULL,
            training_id bigint NOT NULL REFERENCES my_trainings(id) ON DELETE CASCADE,
            file_name   text NOT NULL CHECK (length(file_name) BETWEEN 1 AND 120),
            pages       integer NOT NULL DEFAULT 1,
            chunk_count integer NOT NULL DEFAULT 0,
            created_at  timestamptz NOT NULL DEFAULT now()
        )
        """
    )
    op.execute("CREATE INDEX training_files_owner_idx ON training_files (owner, training_id)")
    op.execute(
        """
        CREATE TABLE teacher_passages (
            id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
            owner       text NOT NULL,
            training_id bigint NOT NULL REFERENCES my_trainings(id) ON DELETE CASCADE,
            file_id     uuid NOT NULL REFERENCES training_files(id) ON DELETE CASCADE,
            file_name   text NOT NULL,
            chunk_index integer NOT NULL,
            page        integer,
            text        text NOT NULL,
            embedding   vector(384) NOT NULL,
            tsv         tsvector GENERATED ALWAYS AS (to_tsvector('english', text)) STORED,
            created_at  timestamptz NOT NULL DEFAULT now()
        )
        """
    )
    op.execute("CREATE INDEX teacher_passages_owner_idx ON teacher_passages (owner)")
    op.execute("CREATE INDEX teacher_passages_file_idx ON teacher_passages (file_id)")
    op.execute("CREATE INDEX teacher_passages_tsv_idx ON teacher_passages USING gin (tsv)")


def downgrade() -> None:
    op.execute("DROP TABLE IF EXISTS teacher_passages")
    op.execute("DROP TABLE IF EXISTS training_files")
