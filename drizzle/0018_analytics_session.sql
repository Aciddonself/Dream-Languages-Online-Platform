ALTER TABLE "analytics_events" ADD COLUMN "session_id" varchar(64);--> statement-breakpoint
UPDATE "analytics_events" SET "session_id" = gen_random_uuid()::text WHERE "session_id" IS NULL;--> statement-breakpoint
ALTER TABLE "analytics_events" ALTER COLUMN "session_id" SET NOT NULL;
