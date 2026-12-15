CREATE TABLE "agent_activity" (
	"id" text PRIMARY KEY NOT NULL,
	"agent_id" text NOT NULL,
	"trip_slug" text,
	"type" text NOT NULL,
	"actor_name" text,
	"note" text,
	"at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "agent_documents" (
	"id" text PRIMARY KEY NOT NULL,
	"agent_id" text NOT NULL,
	"kind" text NOT NULL,
	"file_name" text NOT NULL,
	"mime" text NOT NULL,
	"size_bytes" integer NOT NULL,
	"data" "bytea" NOT NULL,
	"expires_on" date,
	"status" text DEFAULT 'pending' NOT NULL,
	"review_note" text,
	"reviewed_by_name" text,
	"reviewed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "agent_documents_status" CHECK ("agent_documents"."status" in ('pending', 'verified', 'rejected')),
	CONSTRAINT "agent_documents_size" CHECK ("agent_documents"."size_bytes" > 0 and "agent_documents"."size_bytes" <= 5242880)
);
--> statement-breakpoint
CREATE TABLE "agents" (
	"id" text PRIMARY KEY NOT NULL,
	"business_name" text NOT NULL,
	"contact_name" text NOT NULL,
	"email" text NOT NULL,
	"phone" text NOT NULL,
	"city" text,
	"regions" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"years_in_business" integer,
	"website" text,
	"about" text,
	"status" text DEFAULT 'applied' NOT NULL,
	"status_note" text,
	"commission_bps" integer DEFAULT 1500 NOT NULL,
	"password_hash" text,
	"reset_token_hash" text,
	"reset_expires_at" timestamp with time zone,
	"last_sign_in_at" timestamp with time zone,
	"approved_at" timestamp with time zone,
	"approved_by_name" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "agents_status" CHECK ("agents"."status" in ('applied', 'approved', 'suspended', 'removed')),
	CONSTRAINT "agents_commission_range" CHECK ("agents"."commission_bps" between 1500 and 2000)
);
--> statement-breakpoint
CREATE TABLE "trip_agents" (
	"id" text PRIMARY KEY NOT NULL,
	"trip_slug" text NOT NULL,
	"agent_id" text NOT NULL,
	"role" text NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"commission_bps" integer NOT NULL,
	"starts_on" date,
	"ends_on" date,
	"note" text,
	"agreement_version" text NOT NULL,
	"agreement_accepted_at" timestamp with time zone,
	"agreement_accepted_by_name" text,
	"agreement_accepted_ip" text,
	"assigned_by_name" text,
	"ended_at" timestamp with time zone,
	"ended_by_name" text,
	"ended_reason" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "trip_agents_role" CHECK ("trip_agents"."role" in ('main', 'backup')),
	CONSTRAINT "trip_agents_status" CHECK ("trip_agents"."status" in ('pending', 'active', 'ended')),
	CONSTRAINT "trip_agents_commission_range" CHECK ("trip_agents"."commission_bps" between 1500 and 2000),
	CONSTRAINT "trip_agents_ended_consistent" CHECK (("trip_agents"."status" = 'ended') = ("trip_agents"."ended_at" is not null)),
	CONSTRAINT "trip_agents_active_has_agreement" CHECK ("trip_agents"."status" <> 'active' or "trip_agents"."agreement_accepted_at" is not null),
	CONSTRAINT "trip_agents_dates" CHECK ("trip_agents"."ends_on" is null or "trip_agents"."starts_on" is null or "trip_agents"."ends_on" >= "trip_agents"."starts_on")
);
--> statement-breakpoint
ALTER TABLE "agent_activity" ADD CONSTRAINT "agent_activity_agent_id_agents_id_fk" FOREIGN KEY ("agent_id") REFERENCES "public"."agents"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "agent_documents" ADD CONSTRAINT "agent_documents_agent_id_agents_id_fk" FOREIGN KEY ("agent_id") REFERENCES "public"."agents"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "trip_agents" ADD CONSTRAINT "trip_agents_agent_id_agents_id_fk" FOREIGN KEY ("agent_id") REFERENCES "public"."agents"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "agent_activity_agent_idx" ON "agent_activity" USING btree ("agent_id","at");--> statement-breakpoint
CREATE INDEX "agent_documents_agent_idx" ON "agent_documents" USING btree ("agent_id","kind");--> statement-breakpoint
CREATE UNIQUE INDEX "agents_email_unique" ON "agents" USING btree (lower("email"));--> statement-breakpoint
CREATE INDEX "agents_status_idx" ON "agents" USING btree ("status");--> statement-breakpoint
CREATE UNIQUE INDEX "trip_agents_one_live_per_role" ON "trip_agents" USING btree ("trip_slug","role") WHERE "trip_agents"."ended_at" is null;--> statement-breakpoint
CREATE UNIQUE INDEX "trip_agents_one_live_seat_per_agent" ON "trip_agents" USING btree ("trip_slug","agent_id") WHERE "trip_agents"."ended_at" is null;--> statement-breakpoint
CREATE INDEX "trip_agents_agent_idx" ON "trip_agents" USING btree ("agent_id","status");