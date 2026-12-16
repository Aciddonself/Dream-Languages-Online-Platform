ALTER TABLE "timetable_sessions" ADD COLUMN "delivery_mode" varchar(16) DEFAULT 'physical' NOT NULL;
UPDATE "timetable_sessions" SET "delivery_mode" = 'online' WHERE "meet_url" IS NOT NULL AND length(trim("meet_url")) > 0;
