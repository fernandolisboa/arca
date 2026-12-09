-- A family report's rule concerns file members' update requests (#583, ADR-0031). app_api reads
-- and inserts only the identity's own report_rule_request rows, for a report of its own; nobody
-- changes one; app_jobs erases the identity's rows. The functions below are new, since only their
-- owner could replace the #462 ones, and a migration never changes role.
ALTER TABLE "cases"."report_rule_request" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
GRANT SELECT ON "cases"."report_rule_request" TO app_api;
--> statement-breakpoint
GRANT INSERT ("report_id", "account_id", "route_id", "outcome", "request_id") ON "cases"."report_rule_request" TO app_api;
--> statement-breakpoint
GRANT SELECT ("report_id", "account_id", "route_id"), DELETE ON "cases"."report_rule_request" TO app_jobs;
--> statement-breakpoint
-- Files a member's update request for a family report's rule concern, by the transaction's account,
-- under the lock file_update_request takes. Answers `linked` with a member's request of the route
-- that is open, or released into an update that still runs; `running` with no ID while an update
-- of the route runs that no member asked for; otherwise `filed` with the new request, whose origin
-- is `report` and which names the report by ID only. Its caller checks the account's confirmation
-- and limit, as for file_update_request, and keeps the outcome on the author's own report in the
-- same transaction, whose policy rolls back a filing naming anyone else's report.
CREATE FUNCTION "knowledge"."file_report_update_request"(route_arg text, version_arg integer, note_arg text, report_arg uuid)
  RETURNS TABLE (id uuid, outcome text)
  LANGUAGE plpgsql SECURITY DEFINER
  SET search_path = pg_catalog, pg_temp
  AS $$
  #variable_conflict use_column
  DECLARE
    author uuid := nullif(pg_catalog.current_setting('app.account_id', true), '')::uuid;
    found_id uuid;
    filed uuid;
  BEGIN
    IF author IS NULL OR report_arg IS NULL THEN
      RAISE EXCEPTION 'a report''s update request names its author and report' USING ERRCODE = '42501';
    END IF;
    PERFORM pg_catalog.pg_advisory_xact_lock(
      pg_catalog.hashtextextended('knowledge.update_request:' || route_arg, 0));
    SELECT r.id INTO found_id FROM "knowledge"."correction_request" r
     WHERE r.route_id = route_arg AND r.request_kind = 'update'
       AND ("knowledge"."member_request_open"(r.id)
            OR EXISTS (SELECT FROM "knowledge"."correction_event" e
                         JOIN "knowledge"."update_request" u ON u.id = e.update_request_id
                        WHERE e.request_id = r.id AND e.kind = 'released'
                          AND u.requested_at > pg_catalog.clock_timestamp() - interval '1 hour'
                          AND NOT EXISTS (SELECT FROM "knowledge"."update_end" ended
                                           WHERE ended.request_id = u.id)))
     ORDER BY r.created_at DESC, r.id
     LIMIT 1;
    IF found_id IS NOT NULL THEN
      RETURN QUERY SELECT found_id, 'linked'::text;
      RETURN;
    END IF;
    IF EXISTS (SELECT FROM "knowledge"."update_request" u
                WHERE u.route_id = route_arg
                  AND u.requested_at > pg_catalog.clock_timestamp() - interval '1 hour'
                  AND NOT EXISTS (SELECT FROM "knowledge"."update_end" e WHERE e.request_id = u.id)) THEN
      RETURN QUERY SELECT NULL::uuid, 'running'::text;
      RETURN;
    END IF;
    INSERT INTO "knowledge"."correction_request"
        (route_id, version_number, item_kind, note, author_account_id, request_kind, origin, report_id)
      VALUES (route_arg, version_arg, 'version', note_arg, author, 'update', 'report', report_arg)
      RETURNING "knowledge"."correction_request".id INTO filed;
    RETURN QUERY SELECT filed, 'filed'::text;
  END
  $$;
--> statement-breakpoint
-- How the named members' update requests stand, for a report's author: only each release's or
-- decline's kind and whether a release's update ended or failed. No reason, note, author or ID of
-- the update a release started. At most five, a report's most concerns.
CREATE FUNCTION "knowledge"."update_request_states"(ids uuid[])
  RETURNS TABLE (id uuid, events jsonb)
  LANGUAGE sql STABLE SECURITY DEFINER
  SET search_path = pg_catalog, pg_temp
  AS $$
    SELECT r.id,
           (SELECT coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_strip_nulls(pg_catalog.jsonb_build_object(
                     'kind', e.value -> 'kind', 'requestedAt', e.value -> 'requestedAt',
                     'ended', e.value -> 'ended', 'failed', e.value -> 'failed'))
                     ORDER BY e.ordinality), '[]'::jsonb)
              FROM pg_catalog.jsonb_array_elements("knowledge"."member_request_events"(r.id))
                   WITH ORDINALITY AS e(value, ordinality))
      FROM "knowledge"."correction_request" r
     WHERE r.id = ANY (ids) AND r.request_kind = 'update'
       AND nullif(pg_catalog.current_setting('app.account_id', true), '') IS NOT NULL
     ORDER BY r.id
     LIMIT 5
  $$;
--> statement-breakpoint
-- Which of the given members' update requests a family report filed, for an admin's list.
CREATE FUNCTION "knowledge"."report_filed_request_ids"(ids uuid[], basis text, grant_id uuid)
  RETURNS SETOF uuid
  LANGUAGE plpgsql STABLE SECURITY DEFINER
  SET search_path = pg_catalog, pg_temp
  AS $$
  BEGIN
    IF NOT "knowledge"."admin_basis_holds"(basis, grant_id) THEN
      RAISE EXCEPTION 'only an admin reads members'' update requests' USING ERRCODE = '42501';
    END IF;
    RETURN QUERY
      SELECT r.id FROM "knowledge"."correction_request" r
       WHERE r.id = ANY (ids) AND r.request_kind = 'update' AND r.origin = 'report';
  END
  $$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION "knowledge"."file_report_update_request"(text, integer, text, uuid) FROM PUBLIC;
--> statement-breakpoint
REVOKE ALL ON FUNCTION "knowledge"."update_request_states"(uuid[]) FROM PUBLIC;
--> statement-breakpoint
REVOKE ALL ON FUNCTION "knowledge"."report_filed_request_ids"(uuid[], text, uuid) FROM PUBLIC;
--> statement-breakpoint
-- Granted while the migrator still owns them, since only the owner may grant.
GRANT EXECUTE ON FUNCTION "knowledge"."file_report_update_request"(text, integer, text, uuid) TO app_api;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION "knowledge"."update_request_states"(uuid[]) TO app_api;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION "knowledge"."report_filed_request_ids"(uuid[], text, uuid) TO app_api;
--> statement-breakpoint
-- ALTER ... OWNER needs the new owner to hold CREATE on the schema; it holds it only meanwhile.
GRANT CREATE ON SCHEMA "knowledge" TO knowledge_definer;
--> statement-breakpoint
ALTER FUNCTION "knowledge"."file_report_update_request"(text, integer, text, uuid) OWNER TO knowledge_definer;
--> statement-breakpoint
ALTER FUNCTION "knowledge"."update_request_states"(uuid[]) OWNER TO knowledge_definer;
--> statement-breakpoint
ALTER FUNCTION "knowledge"."report_filed_request_ids"(uuid[], text, uuid) OWNER TO knowledge_definer;
--> statement-breakpoint
REVOKE CREATE ON SCHEMA "knowledge" FROM knowledge_definer;
