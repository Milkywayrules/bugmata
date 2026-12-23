-- A deleted report disappears at once, with everything in it.

-- An update may not hide its own row from its author, so this runs as the owner.
-- The worker removes the row and its files later.
CREATE FUNCTION app.delete_report(report text) RETURNS text
  LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path = ''
  AS $$
    UPDATE public.reports r SET deleted_at = now()
    WHERE r.id = report AND r.deleted_at IS NULL
      AND r.workspace_id IN (SELECT app.workspace_ids_as(
        CASE WHEN r.reporter_id = app.user_id() THEN ARRAY['owner', 'admin', 'member'] ELSE ARRAY['owner', 'admin'] END))
    RETURNING r.id
  $$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION app.delete_report FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app.delete_report TO usetarsee_app;
--> statement-breakpoint
DROP POLICY member ON reports;
--> statement-breakpoint
CREATE POLICY member ON reports TO usetarsee_app
  USING (workspace_id IN (SELECT app.workspace_ids())
    AND (app.project_id() IS NULL OR project_id = app.project_id())
    AND deleted_at IS NULL);
--> statement-breakpoint
DO $$
DECLARE name text;
BEGIN
  FOREACH name IN ARRAY ARRAY['captures', 'assets', 'attempts', 'events'] LOOP
    EXECUTE format('DROP POLICY member ON %I', name);
    -- Row security also applies inside, so this asks for a report that this person can see.
    EXECUTE format('CREATE POLICY member ON %1$I TO usetarsee_app
      USING (EXISTS (SELECT 1 FROM reports r
        WHERE r.id = %1$I.report_id AND r.workspace_id = %1$I.workspace_id AND r.project_id = %1$I.project_id))', name);
  END LOOP;
END $$;
--> statement-breakpoint
DROP POLICY worker ON reports;
--> statement-breakpoint
-- The worker can reach only what a person deleted, and not read it.
CREATE POLICY worker ON reports TO usetarsee_worker USING (deleted_at IS NOT NULL);
--> statement-breakpoint
GRANT SELECT (id, deleted_at), DELETE ON reports TO usetarsee_worker;
