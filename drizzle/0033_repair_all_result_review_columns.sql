-- Repair every result column used by grading, review, publication, and promotion.
-- Older production databases can have incomplete migration history; all operations are safe to rerun.
ALTER TABLE "public"."results" ADD COLUMN IF NOT EXISTS "class_id" uuid;--> statement-breakpoint
ALTER TABLE "public"."results" ADD COLUMN IF NOT EXISTS "score" integer;--> statement-breakpoint
ALTER TABLE "public"."results" ADD COLUMN IF NOT EXISTS "listening" integer;--> statement-breakpoint
ALTER TABLE "public"."results" ADD COLUMN IF NOT EXISTS "speaking" integer;--> statement-breakpoint
ALTER TABLE "public"."results" ADD COLUMN IF NOT EXISTS "writing" integer;--> statement-breakpoint
ALTER TABLE "public"."results" ADD COLUMN IF NOT EXISTS "reading" integer;--> statement-breakpoint
ALTER TABLE "public"."results" ADD COLUMN IF NOT EXISTS "translation" integer;--> statement-breakpoint
ALTER TABLE "public"."results" ADD COLUMN IF NOT EXISTS "grammar" integer;--> statement-breakpoint
ALTER TABLE "public"."results" ADD COLUMN IF NOT EXISTS "grade" varchar(32);--> statement-breakpoint
ALTER TABLE "public"."results" ADD COLUMN IF NOT EXISTS "gpa" text;--> statement-breakpoint
ALTER TABLE "public"."results" ADD COLUMN IF NOT EXISTS "comments" text;--> statement-breakpoint
ALTER TABLE "public"."results" ADD COLUMN IF NOT EXISTS "published" boolean NOT NULL DEFAULT false;--> statement-breakpoint
ALTER TABLE "public"."results" ADD COLUMN IF NOT EXISTS "published_at" timestamp;--> statement-breakpoint
ALTER TABLE "public"."results" ADD COLUMN IF NOT EXISTS "promotion_status" varchar(32) DEFAULT 'pending';--> statement-breakpoint
ALTER TABLE "public"."results" ADD COLUMN IF NOT EXISTS "promotion_reason" text;--> statement-breakpoint
ALTER TABLE "public"."results" ADD COLUMN IF NOT EXISTS "promotion_reviewed_by" uuid;--> statement-breakpoint
ALTER TABLE "public"."results" ADD COLUMN IF NOT EXISTS "promoted_at" timestamp;--> statement-breakpoint
ALTER TABLE "public"."results" ADD COLUMN IF NOT EXISTS "created_at" timestamp NOT NULL DEFAULT now();
