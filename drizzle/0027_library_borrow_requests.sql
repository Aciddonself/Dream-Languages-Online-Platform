CREATE TABLE IF NOT EXISTS "public"."library_requests" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "material_id" uuid NOT NULL REFERENCES "public"."materials"("id") ON DELETE CASCADE,
  "student_id" uuid NOT NULL REFERENCES "public"."users"("id") ON DELETE CASCADE,
  "status" varchar(16) DEFAULT 'pending' NOT NULL,
  "requested_at" timestamp DEFAULT now() NOT NULL,
  "reviewed_by" uuid REFERENCES "public"."users"("id"),
  "reviewed_at" timestamp,
  "expires_at" timestamp
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "library_requests_status_idx" ON "public"."library_requests" USING btree ("status", "requested_at");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "library_requests_student_idx" ON "public"."library_requests" USING btree ("student_id", "material_id");
