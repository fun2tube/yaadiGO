CREATE TABLE "seat_holds" (
	"id" text PRIMARY KEY NOT NULL,
	"ref" text NOT NULL,
	"kind" text DEFAULT 'sales' NOT NULL,
	"token" text,
	"trip_slug" text NOT NULL,
	"departure_id" text NOT NULL,
	"seats" integer NOT NULL,
	"status" text DEFAULT 'active' NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"name" text DEFAULT '' NOT NULL,
	"phone" text DEFAULT '' NOT NULL,
	"note" text,
	"lead_id" text,
	"booking_id" text,
	"agent_id" text,
	"commission_bps" integer,
	"commission_fixed" integer,
	"pay_in_full" boolean DEFAULT false NOT NULL,
	"pay_url" text,
	"payment_link_id" text,
	"held_by_id" text,
	"held_by_name" text,
	"released_at" timestamp with time zone,
	"released_by_name" text,
	"converted_at" timestamp with time zone,
	"late" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "seat_holds_seats_positive" CHECK ("seat_holds"."seats" > 0),
	CONSTRAINT "seat_holds_kind" CHECK ("seat_holds"."kind" in ('sales', 'checkout')),
	CONSTRAINT "seat_holds_status" CHECK ("seat_holds"."status" in ('active', 'released', 'converted'))
);
--> statement-breakpoint
ALTER TABLE "seat_holds" ADD CONSTRAINT "seat_holds_booking_id_bookings_id_fk" FOREIGN KEY ("booking_id") REFERENCES "public"."bookings"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "seat_holds_ref_unique" ON "seat_holds" USING btree ("ref");--> statement-breakpoint
CREATE UNIQUE INDEX "seat_holds_token_unique" ON "seat_holds" USING btree ("token");--> statement-breakpoint
CREATE INDEX "seat_holds_trip_idx" ON "seat_holds" USING btree ("trip_slug","status");--> statement-breakpoint
CREATE INDEX "seat_holds_booking_idx" ON "seat_holds" USING btree ("booking_id");--> statement-breakpoint
CREATE UNIQUE INDEX "payments_gateway_ref_unique" ON "payments" USING btree ("reference") WHERE "payments"."reference" like 'pay\_%';--> statement-breakpoint
-- Move existing holds out of the documents table. Old rows lacking a field
-- get the column default; a ref or token seen twice keeps the first row.
INSERT INTO "seat_holds" (
	"id", "ref", "kind", "token", "trip_slug", "departure_id", "seats", "status", "expires_at",
	"name", "phone", "note", "lead_id", "booking_id", "agent_id", "commission_bps", "commission_fixed",
	"pay_in_full", "pay_url", "payment_link_id", "held_by_id", "held_by_name", "released_at",
	"released_by_name", "converted_at", "late", "created_at", "updated_at"
)
SELECT
	d."id",
	coalesce(d."data"->>'ref', d."key", d."id"),
	CASE WHEN d."data"->>'kind' = 'checkout' THEN 'checkout' ELSE 'sales' END,
	nullif(d."data"->>'token', ''),
	d."data"->>'tripSlug',
	d."data"->>'departureId',
	greatest(1, coalesce((d."data"->>'seats')::numeric::integer, 1)),
	CASE WHEN d."data"->>'status' IN ('active', 'released', 'converted') THEN d."data"->>'status' ELSE 'released' END,
	coalesce((d."data"->>'expiresAt')::timestamptz, d."created_at"),
	coalesce(d."data"->>'name', ''),
	coalesce(d."data"->>'phone', ''),
	nullif(d."data"->>'note', ''),
	nullif(d."data"->>'leadId', ''),
	(SELECT b."id" FROM "bookings" b WHERE b."id" = d."data"->>'bookingId'),
	nullif(d."data"->>'agentId', ''),
	(d."data"->>'commissionBps')::numeric::integer,
	(d."data"->>'commissionFixed')::numeric::integer,
	coalesce((d."data"->>'payInFull')::boolean, false),
	nullif(d."data"->>'payUrl', ''),
	nullif(d."data"->>'paymentLinkId', ''),
	nullif(d."data"->>'heldById', ''),
	nullif(d."data"->>'heldByName', ''),
	(d."data"->>'releasedAt')::timestamptz,
	nullif(d."data"->>'releasedByName', ''),
	(d."data"->>'convertedAt')::timestamptz,
	coalesce((d."data"->>'late')::boolean, false),
	coalesce((d."data"->>'createdAt')::timestamptz, d."created_at"),
	d."updated_at"
FROM "documents" d
WHERE d."collection" = 'seatHolds'
	AND d."data"->>'tripSlug' IS NOT NULL
	AND d."data"->>'departureId' IS NOT NULL
ON CONFLICT DO NOTHING;
--> statement-breakpoint
DELETE FROM "documents" WHERE "collection" = 'seatHolds' AND "id" IN (SELECT "id" FROM "seat_holds");
