-- Who to tell when an admin's passkey activation updates a route a family report flagged (#585,
-- ADR-0044). cases_definer reads the reports' stored concerns; app_api only executes the function,
-- which answers account IDs and nothing else: no report, case, reason or version. The API calls it
-- only after an admin's activation of a route version (as for close_rule_reports), never for a
-- session review's stored versions (ADR-0032).
GRANT SELECT ("account_id", "document") ON "cases"."family_report" TO cases_definer;
--> statement-breakpoint
-- The authors of every report with a concern on the route at a version older than the one
-- activated, each once.
CREATE FUNCTION "cases"."rule_concern_authors"(route_arg text, version_arg integer)
  RETURNS SETOF uuid
  LANGUAGE sql STABLE SECURITY DEFINER
  SET search_path = pg_catalog, pg_temp
  AS $$
    SELECT DISTINCT r.account_id
      FROM "cases"."family_report" r
     WHERE nullif(pg_catalog.current_setting('app.account_id', true), '') IS NOT NULL
       AND pg_catalog.jsonb_typeof(r.document -> 'ruleConcerns') = 'array'
       AND EXISTS (
         SELECT FROM pg_catalog.jsonb_array_elements(r.document -> 'ruleConcerns') AS c(concern)
          WHERE c.concern ->> 'routeId' = route_arg
            AND pg_catalog.jsonb_typeof(c.concern -> 'version') = 'number'
            AND (c.concern ->> 'version')::numeric < version_arg)
  $$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION "cases"."rule_concern_authors"(text, integer) FROM PUBLIC;
--> statement-breakpoint
-- Granted while the migrator still owns it, since only the owner may grant.
GRANT EXECUTE ON FUNCTION "cases"."rule_concern_authors"(text, integer) TO app_api;
--> statement-breakpoint
-- ALTER ... OWNER needs the new owner to hold CREATE on the schema; it holds it only meanwhile.
GRANT CREATE ON SCHEMA "cases" TO cases_definer;
--> statement-breakpoint
ALTER FUNCTION "cases"."rule_concern_authors"(text, integer) OWNER TO cases_definer;
--> statement-breakpoint
REVOKE CREATE ON SCHEMA "cases" FROM cases_definer;
