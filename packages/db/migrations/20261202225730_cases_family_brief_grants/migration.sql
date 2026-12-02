-- A member's family brief (ADR-0043). app_api reads, writes and deletes only the identity's own
-- row; app_jobs erases it under the member's identity. No other role sees it.
ALTER TABLE "cases"."family_brief" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
GRANT SELECT, DELETE ON "cases"."family_brief" TO app_api;
--> statement-breakpoint
GRANT INSERT ("account_id", "case_id", "text") ON "cases"."family_brief" TO app_api;
--> statement-breakpoint
GRANT UPDATE ("text", "updated_at") ON "cases"."family_brief" TO app_api;
--> statement-breakpoint
GRANT SELECT, DELETE ON "cases"."family_brief" TO app_jobs;
