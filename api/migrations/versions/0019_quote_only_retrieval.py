"""retrievable_passages also returns APPROVED quote_only passages, tagged

Decision 2026-11-29: CC BY-NC-ND sources are allowed as quote-only. An approved source whose
curation_status is 'quote_only' can now be retrieved; the view tags it (`quote_only`) and carries its
recorded attribution so an answer can show the exact words in quotation marks with the credit.
Sources in 'permission' status stay excluded even when approved, and so does everything not approved.

Revision ID: 0019
Revises: 0018
"""

from alembic import op

revision = "0019"
down_revision = "0018"
branch_labels = None
depends_on = None

COLUMNS = (
    "passage_id, source_id, section, page, page_end, page_label, page_end_label, grade, text, "
    "embedding, tsv, version, recommendation"
)


def _view(*, quote_only: bool) -> None:
    op.execute("DROP VIEW IF EXISTS retrievable_passages")
    held = "('permission')" if quote_only else "('permission', 'quote_only')"
    tags = (
        ", (s.curation_status = 'quote_only') AS quote_only, s.attribution AS source_attribution"
        if quote_only
        else ""
    )
    op.execute(
        f"""
        CREATE VIEW retrievable_passages AS
        SELECT {", ".join("p." + c.strip() for c in COLUMNS.split(","))},
               CASE WHEN s.ratings_verified_at IS NOT NULL THEN p.evidence_rating END
                 AS evidence_rating,
               s.source_type, s.evidence_role, s.jurisdiction, s.year, s.title AS source_title{tags}
        FROM passages p JOIN sources s USING (source_id)
        WHERE s.status = 'approved'
          AND coalesce(s.curation_status, 'ready') NOT IN {held}
        """
    )


def upgrade() -> None:
    _view(quote_only=True)


def downgrade() -> None:
    _view(quote_only=False)
