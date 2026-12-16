CREATE TABLE "website_timetable_entries" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"title" text NOT NULL,
	"description" text,
	"starts_at" timestamp with time zone NOT NULL,
	"ends_at" timestamp with time zone NOT NULL,
	"location" text,
	"delivery_mode" varchar(16) DEFAULT 'physical' NOT NULL,
	"status" varchar(16) DEFAULT 'draft' NOT NULL,
	"created_by" uuid,
	"updated_by" uuid,
	"published_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "website_timetable_entries_times_check" CHECK ("website_timetable_entries"."ends_at" > "website_timetable_entries"."starts_at"),
	CONSTRAINT "website_timetable_entries_delivery_mode_check" CHECK ("website_timetable_entries"."delivery_mode" in ('physical', 'online')),
	CONSTRAINT "website_timetable_entries_status_check" CHECK ("website_timetable_entries"."status" in ('draft', 'published', 'unpublished', 'archived'))
);
--> statement-breakpoint
ALTER TABLE "website_timetable_entries" ADD CONSTRAINT "website_timetable_entries_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "website_timetable_entries" ADD CONSTRAINT "website_timetable_entries_updated_by_users_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "website_timetable_status_starts_idx" ON "website_timetable_entries" USING btree ("status","starts_at");