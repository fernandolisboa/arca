-- Links between a person's finances and the Feudo summary lines they came from (ADR-0048).
-- app_api reads, writes and deletes only the identity's own person's links. They go with their
-- person, or with the asset owner row they name, through the cascades. No other role sees them.
ALTER TABLE "cases"."feudo_link" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
GRANT SELECT, DELETE ON "cases"."feudo_link" TO app_api;
--> statement-breakpoint
GRANT INSERT ("case_id", "person_id", "line", "reference", "asset_id", "imported", "adjusted") ON "cases"."feudo_link" TO app_api;
--> statement-breakpoint
GRANT UPDATE ("asset_id", "imported", "adjusted", "updated_at") ON "cases"."feudo_link" TO app_api;
