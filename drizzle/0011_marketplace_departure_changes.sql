CREATE TABLE "departure_changes" (
	"id" text PRIMARY KEY NOT NULL,
	"trip_slug" text NOT NULL,
	"departure_id" text,
	"agent_id" text NOT NULL,
	"kind" text NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"proposed" jsonb NOT NULL,
	"previous" jsonb,
	"commission_bps" integer NOT NULL,
	"note" text,
	"reviewed_by_name" text,
	"reviewed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "departure_changes_kind" CHECK ("departure_changes"."kind" in ('add', 'edit')),
	CONSTRAINT "departure_changes_status" CHECK ("departure_changes"."status" in ('pending', 'approved', 'returned', 'withdrawn')),
	CONSTRAINT "departure_changes_edit_has_departure" CHECK ("departure_changes"."kind" <> 'edit' or "departure_changes"."departure_id" is not null),
	CONSTRAINT "departure_changes_approved_has_departure" CHECK ("departure_changes"."status" <> 'approved' or "departure_changes"."departure_id" is not null),
	CONSTRAINT "departure_changes_returned_has_note" CHECK ("departure_changes"."status" <> 'returned' or "departure_changes"."note" is not null),
	CONSTRAINT "departure_changes_reviewed" CHECK ("departure_changes"."status" not in ('approved', 'returned') or "departure_changes"."reviewed_at" is not null)
);
--> statement-breakpoint
ALTER TABLE "departure_changes" ADD CONSTRAINT "departure_changes_agent_id_agents_id_fk" FOREIGN KEY ("agent_id") REFERENCES "public"."agents"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "departure_changes_status_idx" ON "departure_changes" USING btree ("status","created_at");--> statement-breakpoint
CREATE INDEX "departure_changes_trip_idx" ON "departure_changes" USING btree ("trip_slug");--> statement-breakpoint
CREATE UNIQUE INDEX "departure_changes_one_pending_edit" ON "departure_changes" USING btree ("trip_slug","departure_id") WHERE "departure_changes"."status" = 'pending' and "departure_changes"."departure_id" is not null;--> statement-breakpoint
CREATE UNIQUE INDEX "departure_changes_one_pending_add" ON "departure_changes" USING btree ("trip_slug",("proposed" ->> 'start')) WHERE "departure_changes"."status" = 'pending' and "departure_changes"."kind" = 'add';