CREATE TABLE "fee_delay_requests" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"student_id" uuid NOT NULL,
	"reason" text NOT NULL,
	"status" varchar(16) DEFAULT 'pending' NOT NULL,
	"reviewed_by" uuid,
	"reviewed_at" timestamp,
	"review_note" text,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "timetable_sessions" ADD COLUMN "publication_status" varchar(16) DEFAULT 'published' NOT NULL;--> statement-breakpoint
ALTER TABLE "timetable_sessions" ALTER COLUMN "publication_status" SET DEFAULT 'pending';--> statement-breakpoint
ALTER TABLE "timetable_sessions" ADD COLUMN "approved_by" uuid;--> statement-breakpoint
ALTER TABLE "timetable_sessions" ADD COLUMN "approved_at" timestamp;--> statement-breakpoint
ALTER TABLE "fee_delay_requests" ADD CONSTRAINT "fee_delay_requests_student_id_users_id_fk" FOREIGN KEY ("student_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fee_delay_requests" ADD CONSTRAINT "fee_delay_requests_reviewed_by_users_id_fk" FOREIGN KEY ("reviewed_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "fee_delay_requests_student_status_idx" ON "fee_delay_requests" USING btree ("student_id","status");--> statement-breakpoint
CREATE INDEX "fee_delay_requests_status_created_idx" ON "fee_delay_requests" USING btree ("status","created_at");--> statement-breakpoint
ALTER TABLE "timetable_sessions" ADD CONSTRAINT "timetable_sessions_approved_by_users_id_fk" FOREIGN KEY ("approved_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;
