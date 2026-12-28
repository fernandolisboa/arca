CREATE TABLE "cases"."feudo_link" (
	"case_id" uuid NOT NULL,
	"person_id" uuid,
	"line" text,
	"reference" text,
	"asset_id" uuid,
	"imported" jsonb NOT NULL,
	"adjusted" boolean DEFAULT false NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "feudo_link_pkey" PRIMARY KEY("person_id","line","reference"),
	CONSTRAINT "feudo_link_asset_key" UNIQUE("asset_id","person_id"),
	CONSTRAINT "feudo_link_line" CHECK ("line" IN ('position', 'income')),
	CONSTRAINT "feudo_link_position_asset" CHECK (("line" = 'position') = ("asset_id" IS NOT NULL)),
	CONSTRAINT "feudo_link_reference_length" CHECK (char_length("reference") BETWEEN 1 AND 200),
	CONSTRAINT "feudo_link_imported_shape" CHECK (jsonb_typeof("imported") = 'object' AND octet_length("imported"::text) <= 512)
);
--> statement-breakpoint
ALTER TABLE "cases"."feudo_link" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "cases"."feudo_link" ADD CONSTRAINT "feudo_link_person_fkey" FOREIGN KEY ("person_id","case_id") REFERENCES "cases"."person"("id","case_id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "cases"."feudo_link" ADD CONSTRAINT "feudo_link_owner_fkey" FOREIGN KEY ("asset_id","person_id") REFERENCES "cases"."asset_owner"("asset_id","person_id") ON DELETE CASCADE;--> statement-breakpoint
CREATE POLICY "feudo_link_select_own" ON "cases"."feudo_link" AS PERMISSIVE FOR SELECT TO "app_api" USING (EXISTS (SELECT 1 FROM "cases"."person" WHERE "cases"."person"."id" = "cases"."feudo_link"."person_id" AND "cases"."person"."account_id" = nullif(current_setting('app.account_id', true), '')::uuid));--> statement-breakpoint
CREATE POLICY "feudo_link_insert_own" ON "cases"."feudo_link" AS PERMISSIVE FOR INSERT TO "app_api" WITH CHECK (EXISTS (SELECT 1 FROM "cases"."person" WHERE "cases"."person"."id" = "cases"."feudo_link"."person_id" AND "cases"."person"."account_id" = nullif(current_setting('app.account_id', true), '')::uuid));--> statement-breakpoint
CREATE POLICY "feudo_link_update_own" ON "cases"."feudo_link" AS PERMISSIVE FOR UPDATE TO "app_api" USING (EXISTS (SELECT 1 FROM "cases"."person" WHERE "cases"."person"."id" = "cases"."feudo_link"."person_id" AND "cases"."person"."account_id" = nullif(current_setting('app.account_id', true), '')::uuid)) WITH CHECK (EXISTS (SELECT 1 FROM "cases"."person" WHERE "cases"."person"."id" = "cases"."feudo_link"."person_id" AND "cases"."person"."account_id" = nullif(current_setting('app.account_id', true), '')::uuid));--> statement-breakpoint
CREATE POLICY "feudo_link_delete_own" ON "cases"."feudo_link" AS PERMISSIVE FOR DELETE TO "app_api" USING (EXISTS (SELECT 1 FROM "cases"."person" WHERE "cases"."person"."id" = "cases"."feudo_link"."person_id" AND "cases"."person"."account_id" = nullif(current_setting('app.account_id', true), '')::uuid));