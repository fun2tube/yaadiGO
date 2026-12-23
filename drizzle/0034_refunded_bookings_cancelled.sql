-- Refunded in full before a refund cancelled the booking (Dec 23): the trip is
-- off, so the seats go back on sale and nothing shows as due.
UPDATE "bookings" b SET "status" = 'cancelled', "seats_held" = 0,
  "cancellation" = jsonb_build_object('by', 'customer', 'at', now(), 'keep', 0, 'reason', 'Refunded in full.', 'refund', r.back / 100.0)
FROM (SELECT "booking_id", -sum("amount_paise") FILTER (WHERE "amount_paise" < 0) AS back FROM "payments" GROUP BY 1) r
WHERE r."booking_id" = b."id" AND b."status" = 'paid' AND b."collected_paise" = 0 AND r.back > 0;
--> statement-breakpoint
-- Leads follow their bookings from now on; bring the old ones in line.
UPDATE "leads" l SET "status" = 'lost', "lost_reason" = 'Booking cancelled', "follow_up_at" = NULL
WHERE l."status" <> 'lost'
  AND EXISTS (SELECT 1 FROM "bookings" b WHERE b."lead_id" = l."id")
  AND NOT EXISTS (SELECT 1 FROM "bookings" b WHERE b."lead_id" = l."id" AND b."status" <> 'cancelled');--> statement-breakpoint
UPDATE "leads" l SET "status" = 'won', "converted_at" = COALESCE(l."converted_at", now()), "follow_up_at" = NULL
WHERE l."status" NOT IN ('won', 'lost')
  AND EXISTS (SELECT 1 FROM "bookings" b WHERE b."lead_id" = l."id" AND b."status" IN ('confirmed', 'part-paid', 'paid', 'in-progress', 'completed'));
