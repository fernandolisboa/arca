-- Family reports (ticket #564). app_api reads, writes and deletes only the identity's own report
-- rows and requests; nobody changes a report. app_jobs reads which account a request belongs to,
-- so the workflow reads the case under that account's identity, and erases the identity's rows.
-- report_usage holds token counts with no account: app_api inserts and reads it; nobody changes it.
ALTER TABLE "cases"."family_report" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "cases"."report_request" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "knowledge"."report_usage" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
GRANT SELECT, DELETE ON "cases"."family_report" TO app_api;
--> statement-breakpoint
GRANT INSERT ("account_id", "case_id", "style", "document", "fingerprints", "brief_updated_at", "model", "prompt_version", "input_tokens", "output_tokens", "cache_read_tokens", "cache_write_tokens", "dropped") ON "cases"."family_report" TO app_api;
--> statement-breakpoint
GRANT SELECT ("id", "account_id"), DELETE ON "cases"."family_report" TO app_jobs;
--> statement-breakpoint
GRANT SELECT ON "cases"."report_request" TO app_api;
--> statement-breakpoint
GRANT INSERT ("account_id", "case_id", "style", "locale") ON "cases"."report_request" TO app_api;
--> statement-breakpoint
GRANT UPDATE ("ended_at", "failure", "report_id") ON "cases"."report_request" TO app_api;
--> statement-breakpoint
GRANT SELECT ("id", "account_id"), DELETE ON "cases"."report_request" TO app_jobs;
--> statement-breakpoint
-- app_migrator owns the usage table and gives up changing, deleting and truncating its rows.
REVOKE UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER ON "knowledge"."report_usage" FROM app_migrator;
--> statement-breakpoint
GRANT SELECT ON "knowledge"."report_usage" TO app_api;
--> statement-breakpoint
GRANT INSERT ("model", "prompt_version", "written", "calls", "input_tokens", "output_tokens", "cache_read_tokens", "cache_write_tokens") ON "knowledge"."report_usage" TO app_api;
