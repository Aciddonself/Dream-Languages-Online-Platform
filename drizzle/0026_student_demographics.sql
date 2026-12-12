ALTER TABLE "public"."users" ADD COLUMN IF NOT EXISTS "gender" varchar(16);
--> statement-breakpoint
ALTER TABLE "public"."users" ADD COLUMN IF NOT EXISTS "age" integer;
--> statement-breakpoint
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'users_age_range_check') THEN
    ALTER TABLE "public"."users" ADD CONSTRAINT "users_age_range_check" CHECK ("age" IS NULL OR ("age" >= 5 AND "age" <= 120));
  END IF;
END $$;
