-- RoadWatch reaches PostgreSQL only through its own API, using the table owner role.
-- Supabase also serves the public schema over a REST API to the `anon` and `authenticated`
-- roles. Those roles must not read or write any RoadWatch table (users holds password hashes).
-- On a plain PostgreSQL server the roles do not exist and this migration changes nothing
-- except enabling row-level security, which never applies to the table owner.
--
-- Rollback (Supabase): ALTER TABLE public.<table> DISABLE ROW LEVEL SECURITY;
--                      GRANT ALL ON public.<table> TO anon, authenticated;
DO $$
DECLARE
  t record;
  r text;
BEGIN
  FOR t IN
    SELECT c.relname
    FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public'
      AND c.relkind IN ('r', 'p')
      AND pg_get_userbyid(c.relowner) = current_user
  LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t.relname);
    FOREACH r IN ARRAY ARRAY['anon', 'authenticated'] LOOP
      IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = r) THEN
        EXECUTE format('REVOKE ALL ON TABLE public.%I FROM %I', t.relname, r);
      END IF;
    END LOOP;
  END LOOP;
  -- Tables created later by this role must not be granted to the public API roles either.
  FOREACH r IN ARRAY ARRAY['anon', 'authenticated'] LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = r) THEN
      EXECUTE format(
        'ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON TABLES FROM %I', r);
    END IF;
  END LOOP;
END
$$;
