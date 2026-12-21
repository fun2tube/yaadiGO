ALTER TABLE "quotations" ADD COLUMN IF NOT EXISTS "reminders" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "quotations" ADD COLUMN IF NOT EXISTS "cold_flagged_at" timestamp with time zone;--> statement-breakpoint
-- Quotations already old enough to have been chased were mailed every hour
-- before this column existed. Mark them as fully reminded so they get no more.
UPDATE "quotations" SET "reminders" = jsonb_build_array(
  jsonb_build_object('step', 1, 'at', now(), 'note', 'backfill'),
  jsonb_build_object('step', 2, 'at', now(), 'note', 'backfill'))
WHERE "status" = 'sent' AND "sent_at" < now() - interval '2 days' AND "reminders" = '[]'::jsonb;--> statement-breakpoint
UPDATE "quotations" SET "cold_flagged_at" = now()
WHERE "status" = 'sent' AND "sent_at" < now() - interval '10 days' AND "cold_flagged_at" IS NULL;
