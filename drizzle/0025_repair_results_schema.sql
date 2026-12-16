-- Repair result columns on production databases where an earlier migration was
-- skipped or only partially applied. Safe to run when these columns already exist.
ALTER TABLE "public"."results" ADD COLUMN IF NOT EXISTS "listening" integer;--> statement-breakpoint
ALTER TABLE "public"."results" ADD COLUMN IF NOT EXISTS "speaking" integer;--> statement-breakpoint
ALTER TABLE "public"."results" ADD COLUMN IF NOT EXISTS "writing" integer;--> statement-breakpoint
ALTER TABLE "public"."results" ADD COLUMN IF NOT EXISTS "grammar" integer;--> statement-breakpoint
ALTER TABLE "public"."results" ADD COLUMN IF NOT EXISTS "promotion_status" varchar(32) DEFAULT 'pending';--> statement-breakpoint
ALTER TABLE "public"."results" ADD COLUMN IF NOT EXISTS "promotion_reason" text;--> statement-breakpoint
ALTER TABLE "public"."results" ADD COLUMN IF NOT EXISTS "promotion_reviewed_by" uuid;--> statement-breakpoint
ALTER TABLE "public"."results" ADD COLUMN IF NOT EXISTS "promoted_at" timestamp;
