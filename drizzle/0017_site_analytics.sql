CREATE TABLE "analytics_events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"event_type" varchar(16) NOT NULL,
	"path" varchar(500) NOT NULL,
	"target_path" varchar(500),
	"source" varchar(80),
	"campaign" varchar(120),
	"occurred_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX "analytics_events_occurred_idx" ON "analytics_events" USING btree ("occurred_at");--> statement-breakpoint
CREATE INDEX "analytics_events_type_path_idx" ON "analytics_events" USING btree ("event_type","path","occurred_at");--> statement-breakpoint
ALTER TABLE public.analytics_events ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY analytics_events_admin_read ON public.analytics_events
  FOR SELECT TO authenticated USING (private.has_role('super_admin', 'admin'));
