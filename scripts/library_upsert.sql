-- Upsert library_export.* into the real tables. Used by scripts/library.sh and `python -m app.ops library-import`.
BEGIN;
-- the source audit trigger needs an actor and a reason; the import leaves an audit row
SELECT set_config('app.actor', 'library-import', true),
       set_config('app.reason', 'Imported from a team library export (approval fields come from the export)', true);
DO $$
DECLARE cols text; sets text;
BEGIN
  SELECT string_agg(quote_ident(column_name), ', '),
         string_agg(quote_ident(column_name) || ' = EXCLUDED.' || quote_ident(column_name), ', ')
           FILTER (WHERE column_name <> 'source_id')
    INTO cols, sets FROM information_schema.columns
    WHERE table_schema = 'library_export' AND table_name = 'sources';
  EXECUTE format('INSERT INTO public.sources (%s) SELECT %s FROM library_export.sources
                  ON CONFLICT (source_id) DO UPDATE SET %s', cols, cols, sets);
  SELECT string_agg(quote_ident(column_name), ', '),
         string_agg(quote_ident(column_name) || ' = EXCLUDED.' || quote_ident(column_name), ', ')
           FILTER (WHERE column_name <> 'passage_id')
    INTO cols, sets FROM information_schema.columns
    WHERE table_schema = 'library_export' AND table_name = 'passages';
  EXECUTE format('INSERT INTO public.passages (%s) SELECT %s FROM library_export.passages
                  ON CONFLICT (passage_id) DO UPDATE SET %s', cols, cols, sets);
END $$;
COMMIT;
SELECT 'Imported ' || (SELECT count(*) FROM library_export.sources) || ' sources, '
    || (SELECT count(*) FROM library_export.passages) || ' passages' AS result;
DROP SCHEMA library_export CASCADE;
