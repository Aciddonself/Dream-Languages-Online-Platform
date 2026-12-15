ALTER TABLE "timetable_sessions" ADD COLUMN "schedule_group_id" uuid;--> statement-breakpoint
ALTER TABLE "timetable_sessions" ADD COLUMN "schedule_type" varchar(20) DEFAULT 'class' NOT NULL;--> statement-breakpoint
ALTER TABLE "timetable_sessions" ADD COLUMN "schedule_start_date" date;--> statement-breakpoint
ALTER TABLE "timetable_sessions" ADD COLUMN "schedule_end_date" date;--> statement-breakpoint
ALTER TABLE "timetable_sessions" ADD COLUMN "repeat_days" jsonb DEFAULT '[]'::jsonb NOT NULL;