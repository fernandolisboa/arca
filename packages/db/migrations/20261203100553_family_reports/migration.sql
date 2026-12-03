CREATE TABLE "cases"."family_report" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"account_id" uuid NOT NULL,
	"case_id" uuid NOT NULL,
	"written_at" timestamp with time zone DEFAULT now() NOT NULL,
	"style" text NOT NULL,
	"document" jsonb NOT NULL,
	"fingerprints" jsonb NOT NULL,
	"brief_updated_at" timestamp with time zone,
	"model" text NOT NULL,
	"prompt_version" text NOT NULL,
	"input_tokens" integer,
	"output_tokens" integer,
	"cache_read_tokens" integer,
	"cache_write_tokens" integer,
	"dropped" integer NOT NULL,
	CONSTRAINT "family_report_style" CHECK ("style" IN ('dossier', 'dashboard', 'journey')),
	CONSTRAINT "family_report_document_shape" CHECK (jsonb_typeof("document") = 'object' AND octet_length("document"::text) <= 524288),
	CONSTRAINT "family_report_fingerprints_shape" CHECK (jsonb_typeof("fingerprints") = 'array' AND octet_length("fingerprints"::text) <= 65536),
	CONSTRAINT "family_report_model_format" CHECK ("model" ~ '^[a-z0-9][a-z0-9.-]{0,63}$'),
	CONSTRAINT "family_report_prompt_version_format" CHECK ("prompt_version" ~ '^[a-z0-9][a-z0-9.-]{0,63}$'),
	CONSTRAINT "family_report_counts" CHECK ("dropped" >= 0 AND coalesce("input_tokens", 0) >= 0 AND coalesce("output_tokens", 0) >= 0 AND coalesce("cache_read_tokens", 0) >= 0 AND coalesce("cache_write_tokens", 0) >= 0)
);
--> statement-breakpoint
ALTER TABLE "cases"."family_report" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "cases"."report_request" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"account_id" uuid NOT NULL,
	"case_id" uuid NOT NULL,
	"style" text NOT NULL,
	"locale" text NOT NULL,
	"requested_at" timestamp with time zone DEFAULT now() NOT NULL,
	"ended_at" timestamp with time zone,
	"failure" text,
	"report_id" uuid,
	CONSTRAINT "report_request_style" CHECK ("style" IN ('dossier', 'dashboard', 'journey')),
	CONSTRAINT "report_request_locale_format" CHECK ("locale" ~ '^[a-z]{2}(-[A-Z]{2})?$'),
	CONSTRAINT "report_request_failure_format" CHECK ("failure" IS NULL OR "failure" ~ '^[a-z_]{1,40}$'),
	CONSTRAINT "report_request_end" CHECK (("ended_at" IS NOT NULL OR ("failure" IS NULL AND "report_id" IS NULL)) AND ("failure" IS NULL OR "report_id" IS NULL))
);
--> statement-breakpoint
ALTER TABLE "cases"."report_request" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "knowledge"."report_usage" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"at" timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
	"model" text NOT NULL,
	"prompt_version" text NOT NULL,
	"written" boolean NOT NULL,
	"calls" integer NOT NULL,
	"input_tokens" integer,
	"output_tokens" integer,
	"cache_read_tokens" integer,
	"cache_write_tokens" integer,
	CONSTRAINT "report_usage_model_format" CHECK ("model" ~ '^[a-z0-9][a-z0-9.-]{0,63}$'),
	CONSTRAINT "report_usage_prompt_version_format" CHECK ("prompt_version" ~ '^[a-z0-9][a-z0-9.-]{0,63}$'),
	CONSTRAINT "report_usage_counts" CHECK ("calls" BETWEEN 1 AND 10 AND coalesce("input_tokens", 0) >= 0 AND coalesce("output_tokens", 0) >= 0 AND coalesce("cache_read_tokens", 0) >= 0 AND coalesce("cache_write_tokens", 0) >= 0)
);
--> statement-breakpoint
ALTER TABLE "knowledge"."report_usage" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE INDEX "family_report_account_written_idx" ON "cases"."family_report" ("account_id","written_at");--> statement-breakpoint
CREATE INDEX "report_request_account_requested_idx" ON "cases"."report_request" ("account_id","requested_at");--> statement-breakpoint
CREATE INDEX "report_request_report_id_idx" ON "cases"."report_request" ("report_id");--> statement-breakpoint
CREATE INDEX "report_usage_at_idx" ON "knowledge"."report_usage" ("at");--> statement-breakpoint
ALTER TABLE "cases"."family_report" ADD CONSTRAINT "family_report_member_fkey" FOREIGN KEY ("case_id","account_id") REFERENCES "cases"."member"("case_id","account_id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "cases"."report_request" ADD CONSTRAINT "report_request_report_id_family_report_id_fkey" FOREIGN KEY ("report_id") REFERENCES "cases"."family_report"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "cases"."report_request" ADD CONSTRAINT "report_request_member_fkey" FOREIGN KEY ("case_id","account_id") REFERENCES "cases"."member"("case_id","account_id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "knowledge"."ai_stage_setting" DROP CONSTRAINT "ai_stage_setting_stage", ADD CONSTRAINT "ai_stage_setting_stage" CHECK ("stage" IN ('research', 'validation', 'correction', 'report'));--> statement-breakpoint
CREATE POLICY "family_report_select_own" ON "cases"."family_report" AS PERMISSIVE FOR SELECT TO "app_api" USING ("cases"."family_report"."account_id" = nullif(current_setting('app.account_id', true), '')::uuid);--> statement-breakpoint
CREATE POLICY "family_report_insert_own" ON "cases"."family_report" AS PERMISSIVE FOR INSERT TO "app_api" WITH CHECK ("cases"."family_report"."account_id" = nullif(current_setting('app.account_id', true), '')::uuid AND cases.is_member("cases"."family_report"."case_id"));--> statement-breakpoint
CREATE POLICY "family_report_delete_own" ON "cases"."family_report" AS PERMISSIVE FOR DELETE TO "app_api" USING ("cases"."family_report"."account_id" = nullif(current_setting('app.account_id', true), '')::uuid);--> statement-breakpoint
CREATE POLICY "family_report_select_own_by_jobs" ON "cases"."family_report" AS PERMISSIVE FOR SELECT TO "app_jobs" USING ("cases"."family_report"."account_id" = nullif(current_setting('app.account_id', true), '')::uuid);--> statement-breakpoint
CREATE POLICY "family_report_delete_own_by_jobs" ON "cases"."family_report" AS PERMISSIVE FOR DELETE TO "app_jobs" USING ("cases"."family_report"."account_id" = nullif(current_setting('app.account_id', true), '')::uuid);--> statement-breakpoint
CREATE POLICY "report_request_select_own" ON "cases"."report_request" AS PERMISSIVE FOR SELECT TO "app_api" USING ("cases"."report_request"."account_id" = nullif(current_setting('app.account_id', true), '')::uuid);--> statement-breakpoint
CREATE POLICY "report_request_insert_own" ON "cases"."report_request" AS PERMISSIVE FOR INSERT TO "app_api" WITH CHECK ("cases"."report_request"."account_id" = nullif(current_setting('app.account_id', true), '')::uuid AND cases.is_member("cases"."report_request"."case_id"));--> statement-breakpoint
CREATE POLICY "report_request_update_own" ON "cases"."report_request" AS PERMISSIVE FOR UPDATE TO "app_api" USING ("cases"."report_request"."account_id" = nullif(current_setting('app.account_id', true), '')::uuid) WITH CHECK ("cases"."report_request"."account_id" = nullif(current_setting('app.account_id', true), '')::uuid);--> statement-breakpoint
CREATE POLICY "report_request_lookup_by_jobs" ON "cases"."report_request" AS PERMISSIVE FOR SELECT TO "app_jobs" USING (true);--> statement-breakpoint
CREATE POLICY "report_request_select_own_by_jobs" ON "cases"."report_request" AS PERMISSIVE FOR SELECT TO "app_jobs" USING ("cases"."report_request"."account_id" = nullif(current_setting('app.account_id', true), '')::uuid);--> statement-breakpoint
CREATE POLICY "report_request_delete_own_by_jobs" ON "cases"."report_request" AS PERMISSIVE FOR DELETE TO "app_jobs" USING ("cases"."report_request"."account_id" = nullif(current_setting('app.account_id', true), '')::uuid);--> statement-breakpoint
CREATE POLICY "report_usage_read" ON "knowledge"."report_usage" AS PERMISSIVE FOR SELECT TO "app_api" USING (true);--> statement-breakpoint
CREATE POLICY "report_usage_insert" ON "knowledge"."report_usage" AS PERMISSIVE FOR INSERT TO "app_api" WITH CHECK (true);