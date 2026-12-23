-- Who may touch which row. The API checks access itself; this is the second
-- wall, for the day when a query forgets to ask.
--
-- The migration runs as the owner of the tables. The API and the worker sign in
-- as roles that own nothing, so row security always applies to them. Every
-- request sets app.user_id (and app.project_id when it came with a token) for
-- its own transaction only. Without them, no row is visible.

CREATE SCHEMA app;
--> statement-breakpoint
CREATE FUNCTION app.user_id() RETURNS text LANGUAGE sql STABLE
  RETURN nullif(current_setting('app.user_id', true), '');
--> statement-breakpoint
CREATE FUNCTION app.project_id() RETURNS text LANGUAGE sql STABLE
  RETURN nullif(current_setting('app.project_id', true), '');
--> statement-breakpoint
-- Runs as the owner, because memberships has row security that needs this answer.
CREATE FUNCTION app.workspace_ids() RETURNS SETOF text
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
  AS $$ SELECT workspace_id FROM public.memberships WHERE user_id = app.user_id() $$;
--> statement-breakpoint
-- A request with a token has no user yet, so it cannot read access_tokens itself.
CREATE FUNCTION app.find_token(hash text)
  RETURNS TABLE (id text, user_id text, project_id text, scopes text[])
  LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path = ''
  AS $$
    WITH valid AS (
      SELECT t.id, t.user_id, t.project_id, t.scopes, t.last_used_at
      FROM public.access_tokens t
      JOIN public.memberships m ON m.workspace_id = t.workspace_id AND m.user_id = t.user_id
      WHERE t.secret_hash = hash AND t.revoked_at IS NULL AND t.expires_at > now()
    ), used AS (
      UPDATE public.access_tokens t SET last_used_at = now() FROM valid
      WHERE t.id = valid.id
        AND (valid.last_used_at IS NULL OR valid.last_used_at < now() - interval '1 minute')
    )
    SELECT valid.id, valid.user_id, valid.project_id, valid.scopes FROM valid
  $$;
--> statement-breakpoint
-- Every person has at least one workspace of their own. Safe to repeat.
CREATE FUNCTION app.ensure_workspace(person text, new_workspace text, new_project text) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
  BEGIN
    PERFORM 1 FROM public.users WHERE id = person FOR UPDATE;
    IF NOT FOUND OR EXISTS (SELECT 1 FROM public.memberships WHERE user_id = person) THEN
      RETURN;
    END IF;
    INSERT INTO public.workspaces (id, name) VALUES (new_workspace, 'My workspace');
    INSERT INTO public.memberships (workspace_id, user_id, role, is_qa)
      VALUES (new_workspace, person, 'owner', true);
    INSERT INTO public.projects (id, workspace_id, name)
      VALUES (new_project, new_workspace, 'My first project');
  END $$;
--> statement-breakpoint
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA app FROM PUBLIC;
--> statement-breakpoint
ALTER TABLE workspaces ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE memberships ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE projects ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY member ON workspaces TO usetarsee_app
  USING (id IN (SELECT app.workspace_ids()));
--> statement-breakpoint
CREATE POLICY member ON memberships TO usetarsee_app
  USING (workspace_id IN (SELECT app.workspace_ids()));
--> statement-breakpoint
CREATE POLICY member ON projects TO usetarsee_app
  USING (workspace_id IN (SELECT app.workspace_ids())
    AND (app.project_id() IS NULL OR id = app.project_id()));
--> statement-breakpoint
CREATE POLICY worker ON projects TO usetarsee_worker USING (true);
--> statement-breakpoint
DO $$
DECLARE name text;
BEGIN
  FOREACH name IN ARRAY ARRAY['access_tokens', 'reports', 'captures', 'assets', 'attempts', 'events'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', name);
    EXECUTE format('CREATE POLICY member ON %I TO usetarsee_app
      USING (workspace_id IN (SELECT app.workspace_ids())
        AND (app.project_id() IS NULL OR project_id = app.project_id()))', name);
    EXECUTE format('CREATE POLICY worker ON %I TO usetarsee_worker USING (true)', name);
  END LOOP;
END $$;
--> statement-breakpoint
-- Grants. A new table is closed to both roles until a migration opens it.
GRANT USAGE ON SCHEMA public, app TO usetarsee_app;
--> statement-breakpoint
GRANT USAGE ON SCHEMA public TO usetarsee_worker;
--> statement-breakpoint
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA app TO usetarsee_app;
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON users, sessions, accounts, verifications, rate_limits TO usetarsee_app;
--> statement-breakpoint
GRANT SELECT ON workspaces, memberships TO usetarsee_app;
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE ON projects, access_tokens, reports TO usetarsee_app;
--> statement-breakpoint
-- A file and an attempt are frozen. Only the check of a file and the verdict are added.
GRANT SELECT, INSERT, UPDATE (ready) ON assets TO usetarsee_app;
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE (verdict, verdict_by, verdict_at, verdict_note, recheck_capture_id)
  ON attempts TO usetarsee_app;
--> statement-breakpoint
-- Captures and history never change once written.
GRANT SELECT, INSERT ON captures, events TO usetarsee_app;
--> statement-breakpoint
GRANT SELECT, DELETE ON reports, assets TO usetarsee_worker;
--> statement-breakpoint
GRANT UPDATE (gone_since) ON assets TO usetarsee_worker;
