-- Sharing a family report with chosen members of its case (#568, ADR-0043): app_api serves
-- requests under row-level security, where only a report's author gives or takes away a grant and
-- the author and the member it names read it; nobody changes one. app_jobs erases the rows that
-- name the identity on either side; the rest go with the report or the membership, through the
-- cascades. No other role reaches the table; the access tests check it.
ALTER TABLE "cases"."report_grant" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
GRANT SELECT, DELETE ON "cases"."report_grant" TO app_api;
--> statement-breakpoint
GRANT INSERT ("report_id", "case_id", "author_account_id", "account_id") ON "cases"."report_grant" TO app_api;
--> statement-breakpoint
GRANT SELECT, DELETE ON "cases"."report_grant" TO app_jobs;
