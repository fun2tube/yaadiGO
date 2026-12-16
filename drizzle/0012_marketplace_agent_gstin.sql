ALTER TABLE "agents" ADD COLUMN "gstin" text;--> statement-breakpoint
ALTER TABLE "agents" ADD COLUMN "gst_status" text DEFAULT 'unknown' NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "agents_gstin_unique" ON "agents" USING btree ("gstin") WHERE "agents"."gstin" is not null;--> statement-breakpoint
ALTER TABLE "agents" ADD CONSTRAINT "agents_gst_status" CHECK ("agents"."gst_status" in ('registered', 'below_threshold', 'unknown'));--> statement-breakpoint
ALTER TABLE "agents" ADD CONSTRAINT "agents_gstin_matches_status" CHECK (("agents"."gst_status" = 'registered') = ("agents"."gstin" is not null));