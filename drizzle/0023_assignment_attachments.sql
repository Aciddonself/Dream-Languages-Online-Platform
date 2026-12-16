ALTER TABLE "assignments" ADD COLUMN "storage_path" text;--> statement-breakpoint
ALTER TABLE "assignments" ADD COLUMN "file_name" text;--> statement-breakpoint
ALTER TABLE "assignments" ADD COLUMN "file_type" varchar(128);--> statement-breakpoint
ALTER TABLE "assignments" ADD COLUMN "file_size_bytes" integer;--> statement-breakpoint
ALTER TABLE "assignments" ADD COLUMN "upload_complete" boolean DEFAULT true NOT NULL;