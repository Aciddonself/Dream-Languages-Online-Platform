ALTER TABLE "timetable_sessions" ADD COLUMN "teacher_attendance_status" varchar(16);
--> statement-breakpoint
ALTER TABLE "discussion_rooms" ADD COLUMN "meet_url" text;
--> statement-breakpoint
ALTER TABLE "discussion_rooms" ADD COLUMN "starts_at" timestamp;
