ALTER TABLE "results" ALTER COLUMN "grade" SET DATA TYPE varchar(32);--> statement-breakpoint
ALTER TABLE "results" ADD COLUMN IF NOT EXISTS "reading" integer;
