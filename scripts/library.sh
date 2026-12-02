#!/usr/bin/env bash
# Export / import the research library (approved, retrievable sources + their passages and embeddings).
#   scripts/library.sh export   -> data/local/library.sql
#   scripts/library.sh import   <- data/local/library.sql
# Only sources the app can retrieve are exported: status = 'approved' AND curation_status is not
# 'permission' (same rule as the retrievable_passages view). The file is licensed source text, the
# repo is public, and data/local/ is gitignored: never commit it or move it outside the team.
set -euo pipefail
cd "$(dirname "$0")/.."

FILE=data/local/library.sql
DB=(docker compose exec -T db)
PSQL=("${DB[@]}" psql -U sor -d "${LIBRARY_DB:-sor}" -v ON_ERROR_STOP=1 -q)

case "${1:-}" in
export)
  mkdir -p data/local
  "${PSQL[@]}" <<'SQL'
DROP SCHEMA IF EXISTS library_export CASCADE;
CREATE SCHEMA library_export;
CREATE TABLE library_export.sources AS
  SELECT * FROM public.sources
  WHERE status = 'approved' AND COALESCE(curation_status, 'ready') <> 'permission';
CREATE TABLE library_export.passages AS
  SELECT p.passage_id, p.source_id, p.section, p.page, p.text, p.embedding, p.version,
         p.recommendation, p.evidence_rating, p.page_end, p.grade, p.page_label, p.page_end_label
  FROM public.passages p JOIN library_export.sources s USING (source_id);
SQL
  trap '"${PSQL[@]}" -c "DROP SCHEMA IF EXISTS library_export CASCADE" >/dev/null' EXIT
  "${DB[@]}" pg_dump -U sor -d "${LIBRARY_DB:-sor}" -n library_export --no-owner --no-privileges >"$FILE"
  "${PSQL[@]}" -At -c "SELECT count(*) || ' sources, ' || (SELECT count(*) FROM library_export.passages) || ' passages' FROM library_export.sources" |
    sed "s|^|Exported |; s|\$| to $FILE (do not commit)|"
  ;;
import)
  [ -f "$FILE" ] || { echo "No $FILE. Ask a teammate for their export (make library-export)." >&2; exit 1; }
  "${PSQL[@]}" -c "DROP SCHEMA IF EXISTS library_export CASCADE"
  "${PSQL[@]}" <"$FILE"
  # Upsert into the real tables (needs `make migrate` first so the columns match).
  "${PSQL[@]}" <scripts/library_upsert.sql
  ;;
*)
  echo "usage: $0 export|import" >&2
  exit 2
  ;;
esac
