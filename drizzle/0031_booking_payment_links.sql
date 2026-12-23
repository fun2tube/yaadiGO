ALTER TABLE "bookings" ADD COLUMN IF NOT EXISTS "payment_links" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "bookings" ADD COLUMN IF NOT EXISTS "payment_qrs" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "bookings" ADD COLUMN IF NOT EXISTS "payment_attempts" jsonb DEFAULT '[]'::jsonb NOT NULL;
