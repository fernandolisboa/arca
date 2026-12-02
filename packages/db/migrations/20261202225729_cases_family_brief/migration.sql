CREATE TABLE "cases"."family_brief" (
	"account_id" uuid PRIMARY KEY,
	"case_id" uuid NOT NULL,
	"text" text NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "family_brief_text_length" CHECK (char_length("text") BETWEEN 1 AND 4000)
);
--> statement-breakpoint
ALTER TABLE "cases"."family_brief" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "cases"."family_brief" ADD CONSTRAINT "family_brief_member_fkey" FOREIGN KEY ("case_id","account_id") REFERENCES "cases"."member"("case_id","account_id") ON DELETE CASCADE;--> statement-breakpoint
CREATE POLICY "family_brief_select_own" ON "cases"."family_brief" AS PERMISSIVE FOR SELECT TO "app_api" USING ("cases"."family_brief"."account_id" = nullif(current_setting('app.account_id', true), '')::uuid);--> statement-breakpoint
CREATE POLICY "family_brief_insert_own" ON "cases"."family_brief" AS PERMISSIVE FOR INSERT TO "app_api" WITH CHECK ("cases"."family_brief"."account_id" = nullif(current_setting('app.account_id', true), '')::uuid AND cases.is_member("cases"."family_brief"."case_id"));--> statement-breakpoint
CREATE POLICY "family_brief_update_own" ON "cases"."family_brief" AS PERMISSIVE FOR UPDATE TO "app_api" USING ("cases"."family_brief"."account_id" = nullif(current_setting('app.account_id', true), '')::uuid) WITH CHECK ("cases"."family_brief"."account_id" = nullif(current_setting('app.account_id', true), '')::uuid);--> statement-breakpoint
CREATE POLICY "family_brief_delete_own" ON "cases"."family_brief" AS PERMISSIVE FOR DELETE TO "app_api" USING ("cases"."family_brief"."account_id" = nullif(current_setting('app.account_id', true), '')::uuid);--> statement-breakpoint
CREATE POLICY "family_brief_select_own_by_jobs" ON "cases"."family_brief" AS PERMISSIVE FOR SELECT TO "app_jobs" USING ("cases"."family_brief"."account_id" = nullif(current_setting('app.account_id', true), '')::uuid);--> statement-breakpoint
CREATE POLICY "family_brief_delete_own_by_jobs" ON "cases"."family_brief" AS PERMISSIVE FOR DELETE TO "app_jobs" USING ("cases"."family_brief"."account_id" = nullif(current_setting('app.account_id', true), '')::uuid);