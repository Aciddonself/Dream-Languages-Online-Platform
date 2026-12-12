CREATE TABLE IF NOT EXISTS "public"."outgoing_invoices" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "invoice_number" varchar(64) NOT NULL UNIQUE,
  "recipient_name" text NOT NULL,
  "recipient_email" varchar(255),
  "recipient_phone" text,
  "purpose" text NOT NULL,
  "amount" integer NOT NULL,
  "currency" varchar(8) DEFAULT 'UGX' NOT NULL,
  "payment_reference" text,
  "paid_at" timestamp NOT NULL,
  "recorded_by" uuid NOT NULL REFERENCES "public"."users"("id"),
  "created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "outgoing_invoices_paid_idx" ON "public"."outgoing_invoices" USING btree ("paid_at");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "outgoing_invoices_recipient_idx" ON "public"."outgoing_invoices" USING btree ("recipient_name");
