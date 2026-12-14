-- Answers for another person (ADR-0045): app_api serves requests under row-level security, where
-- a proposal's author and its person's keeper read it, only the author makes or deletes an open
-- one (a replacement is a delete and a new row), and only the keeper closes it, changing its
-- status and nothing else. app_jobs erases the identity's own proposals; a person's go with the
-- person, through the cascade. No other role reaches the table; the access tests check it. The
-- keeper records the questions they saved on the profile, under its existing policies.
ALTER TABLE "cases"."answer_proposal" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
GRANT SELECT, DELETE ON "cases"."answer_proposal" TO app_api;
--> statement-breakpoint
GRANT INSERT ("case_id", "person_id", "question_id", "author_account_id", "answer") ON "cases"."answer_proposal" TO app_api;
--> statement-breakpoint
GRANT UPDATE ("status", "decided_at") ON "cases"."answer_proposal" TO app_api;
--> statement-breakpoint
GRANT SELECT, DELETE ON "cases"."answer_proposal" TO app_jobs;
--> statement-breakpoint
GRANT INSERT ("answered_questions") ON "cases"."person_profile" TO app_api;
--> statement-breakpoint
GRANT UPDATE ("answered_questions") ON "cases"."person_profile" TO app_api;
