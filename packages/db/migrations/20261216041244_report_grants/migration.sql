CREATE TABLE "cases"."report_grant" (
	"report_id" uuid,
	"case_id" uuid NOT NULL,
	"author_account_id" uuid NOT NULL,
	"account_id" uuid,
	"granted_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "report_grant_pkey" PRIMARY KEY("report_id","account_id"),
	CONSTRAINT "report_grant_not_author" CHECK ("account_id" <> "author_account_id")
);
--> statement-breakpoint
ALTER TABLE "cases"."report_grant" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "cases"."family_report" ADD CONSTRAINT "family_report_id_case_id_account_id_key" UNIQUE("id","case_id","account_id");--> statement-breakpoint
CREATE INDEX "report_grant_account_id_idx" ON "cases"."report_grant" ("account_id");--> statement-breakpoint
ALTER TABLE "cases"."report_grant" ADD CONSTRAINT "report_grant_report_fkey" FOREIGN KEY ("report_id","case_id","author_account_id") REFERENCES "cases"."family_report"("id","case_id","account_id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "cases"."report_grant" ADD CONSTRAINT "report_grant_member_fkey" FOREIGN KEY ("case_id","account_id") REFERENCES "cases"."member"("case_id","account_id") ON DELETE CASCADE;--> statement-breakpoint
CREATE POLICY "family_report_select_granted" ON "cases"."family_report" AS PERMISSIVE FOR SELECT TO "app_api" USING (cases.is_member("cases"."family_report"."case_id") AND EXISTS (SELECT 1 FROM "cases"."report_grant" WHERE "cases"."report_grant"."report_id" = "cases"."family_report"."id" AND "cases"."report_grant"."account_id" = nullif(current_setting('app.account_id', true), '')::uuid));--> statement-breakpoint
CREATE POLICY "report_grant_select_author_or_reader" ON "cases"."report_grant" AS PERMISSIVE FOR SELECT TO "app_api" USING ("cases"."report_grant"."author_account_id" = nullif(current_setting('app.account_id', true), '')::uuid OR "cases"."report_grant"."account_id" = nullif(current_setting('app.account_id', true), '')::uuid);--> statement-breakpoint
CREATE POLICY "report_grant_insert_author" ON "cases"."report_grant" AS PERMISSIVE FOR INSERT TO "app_api" WITH CHECK ("cases"."report_grant"."author_account_id" = nullif(current_setting('app.account_id', true), '')::uuid AND cases.is_member("cases"."report_grant"."case_id"));--> statement-breakpoint
CREATE POLICY "report_grant_delete_author" ON "cases"."report_grant" AS PERMISSIVE FOR DELETE TO "app_api" USING ("cases"."report_grant"."author_account_id" = nullif(current_setting('app.account_id', true), '')::uuid);--> statement-breakpoint
CREATE POLICY "report_grant_author_select_own_by_jobs" ON "cases"."report_grant" AS PERMISSIVE FOR SELECT TO "app_jobs" USING ("cases"."report_grant"."author_account_id" = nullif(current_setting('app.account_id', true), '')::uuid);--> statement-breakpoint
CREATE POLICY "report_grant_author_delete_own_by_jobs" ON "cases"."report_grant" AS PERMISSIVE FOR DELETE TO "app_jobs" USING ("cases"."report_grant"."author_account_id" = nullif(current_setting('app.account_id', true), '')::uuid);--> statement-breakpoint
CREATE POLICY "report_grant_reader_select_own_by_jobs" ON "cases"."report_grant" AS PERMISSIVE FOR SELECT TO "app_jobs" USING ("cases"."report_grant"."account_id" = nullif(current_setting('app.account_id', true), '')::uuid);--> statement-breakpoint
CREATE POLICY "report_grant_reader_delete_own_by_jobs" ON "cases"."report_grant" AS PERMISSIVE FOR DELETE TO "app_jobs" USING ("cases"."report_grant"."account_id" = nullif(current_setting('app.account_id', true), '')::uuid);