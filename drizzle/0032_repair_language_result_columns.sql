ALTER TABLE "results" ADD COLUMN IF NOT EXISTS "reading" integer;--> statement-breakpoint
ALTER TABLE "results" ADD COLUMN IF NOT EXISTS "translation" integer;--> statement-breakpoint
ALTER TABLE "results" ALTER COLUMN "grade" SET DATA TYPE varchar(32);
