CREATE TABLE "cases"."answer_proposal" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"case_id" uuid NOT NULL,
	"person_id" uuid NOT NULL,
	"question_id" text NOT NULL,
	"author_account_id" uuid NOT NULL,
	"answer" jsonb NOT NULL,
	"status" text DEFAULT 'open' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"decided_at" timestamp with time zone,
	CONSTRAINT "answer_proposal_status" CHECK ("status" IN ('open', 'accepted', 'declined', 'superseded')),
	CONSTRAINT "answer_proposal_decided_at" CHECK (("status" = 'open') = ("decided_at" IS NULL)),
	CONSTRAINT "answer_proposal_question_id_format" CHECK ("question_id" ~ '^[a-zA-Z]{1,64}$'),
	CONSTRAINT "answer_proposal_answer_shape" CHECK (jsonb_typeof("answer") = 'object' AND octet_length("answer"::text) <= 32768),
	CONSTRAINT "answer_proposal_answer_question" CHECK ("answer" ->> 'questionId' = "question_id" AND "answer" ? 'answer')
);
--> statement-breakpoint
ALTER TABLE "cases"."answer_proposal" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "cases"."person_profile" ADD COLUMN "answered_questions" text[] DEFAULT '{}'::text[] NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "answer_proposal_open_key" ON "cases"."answer_proposal" ("person_id","question_id","author_account_id") WHERE "status" = 'open';--> statement-breakpoint
CREATE INDEX "answer_proposal_author_account_id_idx" ON "cases"."answer_proposal" ("author_account_id");--> statement-breakpoint
ALTER TABLE "cases"."answer_proposal" ADD CONSTRAINT "answer_proposal_person_fkey" FOREIGN KEY ("person_id","case_id") REFERENCES "cases"."person"("id","case_id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "cases"."answer_proposal" ADD CONSTRAINT "answer_proposal_author_fkey" FOREIGN KEY ("case_id","author_account_id") REFERENCES "cases"."member"("case_id","account_id") ON DELETE CASCADE;--> statement-breakpoint
CREATE POLICY "answer_proposal_select_author_or_keeper" ON "cases"."answer_proposal" AS PERMISSIVE FOR SELECT TO "app_api" USING ("cases"."answer_proposal"."author_account_id" = nullif(current_setting('app.account_id', true), '')::uuid OR EXISTS (SELECT 1 FROM "cases"."person" WHERE "cases"."person"."id" = "cases"."answer_proposal"."person_id" AND "cases"."person"."keeper_account_id" = nullif(current_setting('app.account_id', true), '')::uuid));--> statement-breakpoint
CREATE POLICY "answer_proposal_insert_author" ON "cases"."answer_proposal" AS PERMISSIVE FOR INSERT TO "app_api" WITH CHECK ("cases"."answer_proposal"."author_account_id" = nullif(current_setting('app.account_id', true), '')::uuid AND cases.is_member("cases"."answer_proposal"."case_id") AND NOT EXISTS (SELECT 1 FROM "cases"."person" WHERE "cases"."person"."id" = "cases"."answer_proposal"."person_id" AND "cases"."person"."keeper_account_id" = nullif(current_setting('app.account_id', true), '')::uuid) AND "cases"."answer_proposal"."status" = 'open');--> statement-breakpoint
CREATE POLICY "answer_proposal_update_keeper" ON "cases"."answer_proposal" AS PERMISSIVE FOR UPDATE TO "app_api" USING (EXISTS (SELECT 1 FROM "cases"."person" WHERE "cases"."person"."id" = "cases"."answer_proposal"."person_id" AND "cases"."person"."keeper_account_id" = nullif(current_setting('app.account_id', true), '')::uuid) AND "cases"."answer_proposal"."status" = 'open') WITH CHECK (EXISTS (SELECT 1 FROM "cases"."person" WHERE "cases"."person"."id" = "cases"."answer_proposal"."person_id" AND "cases"."person"."keeper_account_id" = nullif(current_setting('app.account_id', true), '')::uuid) AND "cases"."answer_proposal"."status" <> 'open');--> statement-breakpoint
CREATE POLICY "answer_proposal_delete_author" ON "cases"."answer_proposal" AS PERMISSIVE FOR DELETE TO "app_api" USING ("cases"."answer_proposal"."author_account_id" = nullif(current_setting('app.account_id', true), '')::uuid AND "cases"."answer_proposal"."status" = 'open');--> statement-breakpoint
CREATE POLICY "answer_proposal_select_own_by_jobs" ON "cases"."answer_proposal" AS PERMISSIVE FOR SELECT TO "app_jobs" USING ("cases"."answer_proposal"."author_account_id" = nullif(current_setting('app.account_id', true), '')::uuid);--> statement-breakpoint
CREATE POLICY "answer_proposal_delete_own_by_jobs" ON "cases"."answer_proposal" AS PERMISSIVE FOR DELETE TO "app_jobs" USING ("cases"."answer_proposal"."author_account_id" = nullif(current_setting('app.account_id', true), '')::uuid);