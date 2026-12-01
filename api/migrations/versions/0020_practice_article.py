"""source_type 'practice_article' (The Reading Teacher practice pieces are not studies)

Pennell et al. 2024 and Hiebert 2024 are practice articles in The Reading Teacher, but they were
labelled "single study". A practice article is not a study: it carries no weight in the evidence
label (the label rules are unchanged: only reviews, rated guides and large controlled studies
raise it), and it is still held to the recent-years filter in retrieval. Rows are matched by DOI,
not by id, so this works in any database. Status and approval are not touched.

Revision ID: 0020
Revises: 0019
"""

from alembic import op

revision = "0020"
down_revision = "0019"
branch_labels = None
depends_on = None

TYPES = "'practice_guide','meta_analysis','study','foundational','government_guide'"
DOIS = ("10.1002/trtr.2287", "10.1002/trtr.2303")  # Pennell et al. 2024; Hiebert 2024


def upgrade() -> None:
    op.execute("ALTER TABLE sources DROP CONSTRAINT sources_source_type_check")
    op.execute(
        f"""ALTER TABLE sources ADD CONSTRAINT sources_source_type_check
            CHECK (source_type IN ({TYPES},'practice_article'))"""
    )
    for doi in DOIS:
        op.execute(
            f"UPDATE sources SET source_type = 'practice_article' "  # noqa: S608 (constants)
            f"WHERE source_type = 'study' AND doi LIKE '%{doi}'"
        )


def downgrade() -> None:
    op.execute("UPDATE sources SET source_type = 'study' WHERE source_type = 'practice_article'")
    op.execute("ALTER TABLE sources DROP CONSTRAINT sources_source_type_check")
    op.execute(
        f"ALTER TABLE sources ADD CONSTRAINT sources_source_type_check CHECK (source_type IN ({TYPES}))"
    )
