-- Repair columns selected by the admin/HOD results review dashboard.
-- Safe when earlier production migrations were skipped or only partly applied.
ALTER TABLE "public"."users" ADD COLUMN IF NOT EXISTS "display_name" text;--> statement-breakpoint
ALTER TABLE "public"."users" ADD COLUMN IF NOT EXISTS "first_name" text;--> statement-breakpoint
ALTER TABLE "public"."users" ADD COLUMN IF NOT EXISTS "last_name" text;--> statement-breakpoint
ALTER TABLE "public"."users" ADD COLUMN IF NOT EXISTS "registration_number" varchar(64);--> statement-breakpoint
ALTER TABLE "public"."users" ADD COLUMN IF NOT EXISTS "document_stamped_at" timestamp;--> statement-breakpoint
ALTER TABLE "public"."users" ADD COLUMN IF NOT EXISTS "document_stamper_name" text;--> statement-breakpoint
ALTER TABLE "public"."users" ADD COLUMN IF NOT EXISTS "document_stamper_title" varchar(64);--> statement-breakpoint
ALTER TABLE "public"."exams" ADD COLUMN IF NOT EXISTS "title" text;--> statement-breakpoint
ALTER TABLE "public"."exams" ADD COLUMN IF NOT EXISTS "class_id" uuid;--> statement-breakpoint
ALTER TABLE "public"."exams" ADD COLUMN IF NOT EXISTS "assessment_type" varchar(32) NOT NULL DEFAULT 'test';--> statement-breakpoint
ALTER TABLE "public"."classes" ADD COLUMN IF NOT EXISTS "name" text;--> statement-breakpoint
ALTER TABLE "public"."departments" ADD COLUMN IF NOT EXISTS "code" varchar(16);--> statement-breakpoint
ALTER TABLE "public"."enrolments" ADD COLUMN IF NOT EXISTS "status" varchar(32) NOT NULL DEFAULT 'active';
