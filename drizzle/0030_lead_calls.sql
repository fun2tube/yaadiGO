ALTER TABLE "leads" ADD COLUMN IF NOT EXISTS "calls" jsonb DEFAULT '[]'::jsonb NOT NULL;
--> statement-breakpoint
ALTER TABLE "leads" ADD COLUMN IF NOT EXISTS "package_slug" text;--> statement-breakpoint
ALTER TABLE "seat_holds" ADD COLUMN IF NOT EXISTS "coupon_code" text;--> statement-breakpoint
ALTER TABLE "seat_holds" ADD COLUMN IF NOT EXISTS "discount_paise" bigint DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "seat_holds" ADD COLUMN IF NOT EXISTS "offer_recorded_at" timestamp with time zone;
