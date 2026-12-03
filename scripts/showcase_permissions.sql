-- Run as postgres after all migrations, in the dedicated showcase project only.
-- Create the showcase_api login first and give it a password with psql's \password.
BEGIN;
REVOKE CREATE ON SCHEMA public FROM PUBLIC, anon, authenticated;
REVOKE ALL ON ALL TABLES IN SCHEMA public FROM PUBLIC, anon, authenticated;
REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON ALL FUNCTIONS IN SCHEMA public FROM PUBLIC, anon, authenticated;
ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON TABLES FROM anon, authenticated;
ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON SEQUENCES FROM anon, authenticated;
ALTER DEFAULT PRIVILEGES REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC;
ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE EXECUTE ON FUNCTIONS FROM anon, authenticated;

GRANT USAGE ON SCHEMA public, extensions TO showcase_api;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO showcase_api;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO showcase_api;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA public TO showcase_api;
REVOKE INSERT, UPDATE, DELETE ON TABLE public.alembic_version FROM showcase_api;
ALTER ROLE showcase_api IN DATABASE postgres SET search_path TO public, extensions;
COMMIT;
