ALTER TABLE "public"."certificates" ALTER COLUMN "level" SET DATA TYPE text;
--> statement-breakpoint
ALTER TABLE "public"."certificates" ADD COLUMN IF NOT EXISTS "department_id" uuid;
--> statement-breakpoint
ALTER TABLE "public"."certificates" ADD COLUMN IF NOT EXISTS "department_name" text;
--> statement-breakpoint
ALTER TABLE "public"."certificates" ADD COLUMN IF NOT EXISTS "completed_levels" jsonb;
--> statement-breakpoint
ALTER TABLE "public"."certificates" ADD COLUMN IF NOT EXISTS "certificate_number" varchar(64);
--> statement-breakpoint
ALTER TABLE "public"."certificates" ADD COLUMN IF NOT EXISTS "fee_balance_at_issue" integer DEFAULT 0 NOT NULL;
--> statement-breakpoint
ALTER TABLE "public"."certificates" ADD COLUMN IF NOT EXISTS "fee_cleared_at" timestamp;
--> statement-breakpoint
ALTER TABLE "public"."certificates" ADD COLUMN IF NOT EXISTS "completed_at" timestamp;
--> statement-breakpoint
ALTER TABLE "public"."certificates" ADD COLUMN IF NOT EXISTS "issued_by" uuid;
--> statement-breakpoint
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'certificates_department_id_departments_id_fk') THEN
    ALTER TABLE "public"."certificates" ADD CONSTRAINT "certificates_department_id_departments_id_fk"
      FOREIGN KEY ("department_id") REFERENCES "public"."departments"("id");
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'certificates_issued_by_users_id_fk') THEN
    ALTER TABLE "public"."certificates" ADD CONSTRAINT "certificates_issued_by_users_id_fk"
      FOREIGN KEY ("issued_by") REFERENCES "public"."users"("id");
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'certificates_certificate_number_unique') THEN
    ALTER TABLE "public"."certificates" ADD CONSTRAINT "certificates_certificate_number_unique" UNIQUE ("certificate_number");
  END IF;
END $$;
