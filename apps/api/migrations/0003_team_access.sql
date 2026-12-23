-- Who may touch the tables for teams, limits and sign-in through the browser.

-- Runs as the owner, like app.workspace_ids(). A token never manages a workspace.
CREATE FUNCTION app.workspace_ids_as(roles text[]) RETURNS SETOF text
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
  AS $$
    SELECT workspace_id FROM public.memberships
    WHERE user_id = app.user_id() AND role = ANY (roles) AND app.project_id() IS NULL
  $$;
--> statement-breakpoint
-- The verified address of the person who asks.
CREATE FUNCTION app.email() RETURNS text
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
  AS $$ SELECT lower(email) FROM public.users WHERE id = app.user_id() AND email_verified $$;
--> statement-breakpoint
-- Changes to who is in a workspace wait for each other, until the transaction ends.
-- Whoever takes this lock has to read the memberships again afterwards.
CREATE FUNCTION app.lock_workspace(workspace text) RETURNS void LANGUAGE sql VOLATILE
  AS $$ SELECT pg_advisory_xact_lock(hashtextextended(workspace, 0)) $$;
--> statement-breakpoint
-- An invitation is worth nothing once its sender may not invite any more.
CREATE FUNCTION app.may_invite(person text, workspace text, invited_role text) RETURNS boolean
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
  AS $$
    SELECT EXISTS (
      SELECT 1 FROM public.memberships WHERE workspace_id = workspace AND user_id = person
        AND (role = 'owner' OR (role = 'admin' AND invited_role = 'member'))
    )
  $$;
--> statement-breakpoint
-- The invited person is not a member yet, so row security hides all of this.
CREATE FUNCTION app.received_invitations()
  RETURNS TABLE (id text, role text, is_qa boolean, expires_at timestamptz, workspace text, inviter_name text, inviter_email text)
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
  AS $$
    SELECT i.id, i.role, i.is_qa, i.expires_at, w.name, u.name, u.email
    FROM public.invitations i
    JOIN public.workspaces w ON w.id = i.workspace_id
    JOIN public.users u ON u.id = i.invited_by
    WHERE i.email = app.email() AND i.expires_at > now()
      AND app.may_invite(i.invited_by, i.workspace_id, i.role)
    ORDER BY i.created_at DESC
  $$;
--> statement-breakpoint
-- Returns the workspace, or nothing. Someone who is a member already keeps their role.
CREATE FUNCTION app.accept_invitation(invitation text) RETURNS text
  LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = ''
  AS $$
  DECLARE
    place text;
    used public.invitations;
  BEGIN
    SELECT workspace_id INTO place FROM public.invitations WHERE id = invitation AND email = app.email();
    IF NOT FOUND THEN RETURN NULL; END IF;
    PERFORM app.lock_workspace(place);
    DELETE FROM public.invitations i
      WHERE i.id = invitation AND i.email = app.email() AND i.expires_at > now()
        AND app.may_invite(i.invited_by, i.workspace_id, i.role)
      RETURNING i.* INTO used;
    IF NOT FOUND THEN RETURN NULL; END IF;
    INSERT INTO public.memberships (workspace_id, user_id, role, is_qa)
      VALUES (used.workspace_id, app.user_id(), used.role, used.is_qa)
      ON CONFLICT DO NOTHING;
    RETURN used.workspace_id;
  END $$;
--> statement-breakpoint
CREATE FUNCTION app.decline_invitation(invitation text) RETURNS text
  LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path = ''
  AS $$ DELETE FROM public.invitations WHERE id = invitation AND email = app.email() RETURNING id $$;
--> statement-breakpoint
-- The program that sends a code has no user yet. One try uses the code up.
CREATE FUNCTION app.use_connection_code(hash text)
  RETURNS TABLE (user_id text, project_id text, client text, name text, redirect_uri text, code_challenge text)
  LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path = ''
  AS $$
    WITH used AS (DELETE FROM public.connection_codes c WHERE c.code_hash = hash RETURNING c.*)
    SELECT used.user_id, used.project_id, used.client, used.name, used.redirect_uri, used.code_challenge
    FROM used WHERE used.expires_at > now()
  $$;
--> statement-breakpoint
-- Counts one more and returns the new count, or nothing when the limit is reached.
CREATE FUNCTION app.take(what text, most integer, seconds integer) RETURNS integer
  LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path = ''
  AS $$
    INSERT INTO public.counters AS c (key, started_at, count) SELECT what, now(), 1 WHERE most > 0
    ON CONFLICT (key) DO UPDATE SET
      count = CASE WHEN c.started_at <= now() - make_interval(secs => seconds) THEN 1 ELSE c.count + 1 END,
      started_at = CASE WHEN c.started_at <= now() - make_interval(secs => seconds) THEN now() ELSE c.started_at END
    WHERE c.count < most OR c.started_at <= now() - make_interval(secs => seconds)
    RETURNING c.count
  $$;
--> statement-breakpoint
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA app FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA app TO usetarsee_app;
--> statement-breakpoint
DROP POLICY member ON workspaces;
--> statement-breakpoint
CREATE POLICY member ON workspaces FOR SELECT TO usetarsee_app
  USING (id IN (SELECT app.workspace_ids()));
--> statement-breakpoint
CREATE POLICY rename ON workspaces FOR UPDATE TO usetarsee_app
  USING (id IN (SELECT app.workspace_ids_as(ARRAY['owner', 'admin'])));
--> statement-breakpoint
DROP POLICY member ON memberships;
--> statement-breakpoint
CREATE POLICY member ON memberships FOR SELECT TO usetarsee_app
  USING (workspace_id IN (SELECT app.workspace_ids()));
--> statement-breakpoint
CREATE POLICY owner_changes ON memberships FOR UPDATE TO usetarsee_app
  USING (workspace_id IN (SELECT app.workspace_ids_as(ARRAY['owner'])));
--> statement-breakpoint
CREATE POLICY admin_changes ON memberships FOR UPDATE TO usetarsee_app
  USING (role = 'member' AND workspace_id IN (SELECT app.workspace_ids_as(ARRAY['admin'])));
--> statement-breakpoint
CREATE POLICY removal ON memberships FOR DELETE TO usetarsee_app
  USING (workspace_id IN (SELECT app.workspace_ids_as(ARRAY['owner']))
    OR (role = 'member' AND workspace_id IN (SELECT app.workspace_ids_as(ARRAY['admin'])))
    OR (user_id = app.user_id() AND app.project_id() IS NULL));
--> statement-breakpoint
ALTER TABLE invitations ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY manager_reads ON invitations FOR SELECT TO usetarsee_app
  USING (workspace_id IN (SELECT app.workspace_ids_as(ARRAY['owner', 'admin'])));
--> statement-breakpoint
CREATE POLICY manager_revokes ON invitations FOR DELETE TO usetarsee_app
  USING (workspace_id IN (SELECT app.workspace_ids_as(ARRAY['owner']))
    OR ((role = 'member' OR expires_at <= now())
      AND workspace_id IN (SELECT app.workspace_ids_as(ARRAY['admin']))));
--> statement-breakpoint
CREATE POLICY manager_invites ON invitations FOR INSERT TO usetarsee_app
  WITH CHECK (invited_by = app.user_id() AND app.may_invite(app.user_id(), workspace_id, role)
    AND app.project_id() IS NULL);
--> statement-breakpoint
CREATE POLICY worker ON invitations TO usetarsee_worker USING (true);
--> statement-breakpoint
ALTER TABLE connection_codes ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY own ON connection_codes FOR INSERT TO usetarsee_app
  WITH CHECK (user_id = app.user_id() AND app.project_id() IS NULL
    AND workspace_id IN (SELECT app.workspace_ids()));
--> statement-breakpoint
CREATE POLICY worker ON connection_codes TO usetarsee_worker USING (true);
--> statement-breakpoint
ALTER TABLE counters ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY worker ON counters TO usetarsee_worker USING (true);
--> statement-breakpoint
GRANT UPDATE (name) ON workspaces TO usetarsee_app;
--> statement-breakpoint
GRANT UPDATE (role, is_qa), DELETE ON memberships TO usetarsee_app;
--> statement-breakpoint
GRANT SELECT, INSERT, DELETE ON invitations TO usetarsee_app;
--> statement-breakpoint
GRANT INSERT ON connection_codes TO usetarsee_app;
--> statement-breakpoint
-- The worker sees when these ended, and not whose they were.
GRANT SELECT (expires_at), DELETE ON sessions, verifications, invitations, connection_codes TO usetarsee_worker;
--> statement-breakpoint
GRANT SELECT (expires_at, revoked_at), DELETE ON access_tokens TO usetarsee_worker;
--> statement-breakpoint
GRANT SELECT (started_at), DELETE ON counters TO usetarsee_worker;
