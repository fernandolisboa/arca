CREATE TABLE "cases"."report_rule_request" (
	"report_id" uuid,
	"account_id" uuid NOT NULL,
	"route_id" text,
	"outcome" text NOT NULL,
	"request_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "report_rule_request_pkey" PRIMARY KEY("report_id","route_id"),
	CONSTRAINT "report_rule_request_route_id_format" CHECK ("route_id" ~ '^[a-z]{2}-[a-z0-9][a-z0-9-]{0,62}$'),
	CONSTRAINT "report_rule_request_outcome" CHECK ("outcome" IN ('filed', 'linked', 'running', 'current', 'refused')),
	CONSTRAINT "report_rule_request_request" CHECK (("outcome" IN ('filed', 'linked')) = ("request_id" IS NOT NULL))
);
--> statement-breakpoint
ALTER TABLE "cases"."report_rule_request" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "knowledge"."correction_request" ADD COLUMN "origin" text DEFAULT 'member' NOT NULL;--> statement-breakpoint
ALTER TABLE "knowledge"."correction_request" ADD COLUMN "report_id" uuid;--> statement-breakpoint
CREATE INDEX "report_rule_request_account_idx" ON "cases"."report_rule_request" ("account_id");--> statement-breakpoint
ALTER TABLE "cases"."report_rule_request" ADD CONSTRAINT "report_rule_request_report_id_family_report_id_fkey" FOREIGN KEY ("report_id") REFERENCES "cases"."family_report"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "knowledge"."correction_request" ADD CONSTRAINT "correction_request_origin" CHECK ("origin" IN ('member', 'report'));--> statement-breakpoint
ALTER TABLE "knowledge"."correction_request" ADD CONSTRAINT "correction_request_report_origin" CHECK (CASE WHEN "origin" = 'report' THEN "report_id" IS NOT NULL AND "request_kind" = 'update'
        ELSE "report_id" IS NULL END);--> statement-breakpoint
CREATE POLICY "report_rule_request_select_own" ON "cases"."report_rule_request" AS PERMISSIVE FOR SELECT TO "app_api" USING ("cases"."report_rule_request"."account_id" = nullif(current_setting('app.account_id', true), '')::uuid);--> statement-breakpoint
CREATE POLICY "report_rule_request_insert_own" ON "cases"."report_rule_request" AS PERMISSIVE FOR INSERT TO "app_api" WITH CHECK ("cases"."report_rule_request"."account_id" = nullif(current_setting('app.account_id', true), '')::uuid AND EXISTS (SELECT 1 FROM "cases"."family_report" WHERE "cases"."family_report"."id" = "cases"."report_rule_request"."report_id" AND "cases"."family_report"."account_id" = nullif(current_setting('app.account_id', true), '')::uuid));--> statement-breakpoint
CREATE POLICY "report_rule_request_select_own_by_jobs" ON "cases"."report_rule_request" AS PERMISSIVE FOR SELECT TO "app_jobs" USING ("cases"."report_rule_request"."account_id" = nullif(current_setting('app.account_id', true), '')::uuid);--> statement-breakpoint
CREATE POLICY "report_rule_request_delete_own_by_jobs" ON "cases"."report_rule_request" AS PERMISSIVE FOR DELETE TO "app_jobs" USING ("cases"."report_rule_request"."account_id" = nullif(current_setting('app.account_id', true), '')::uuid);