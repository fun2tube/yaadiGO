CREATE TABLE "agent_payouts" (
	"id" text PRIMARY KEY NOT NULL,
	"agent_id" text NOT NULL,
	"trip_slug" text NOT NULL,
	"departure_id" text NOT NULL,
	"tranche" text NOT NULL,
	"amount_paise" bigint NOT NULL,
	"reference" text NOT NULL,
	"paid_on" date NOT NULL,
	"note" text,
	"recorded_by_name" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "agent_payouts_tranche" CHECK ("agent_payouts"."tranche" in ('before', 'after')),
	CONSTRAINT "agent_payouts_not_zero" CHECK ("agent_payouts"."amount_paise" <> 0),
	CONSTRAINT "agent_payouts_reversal_has_note" CHECK ("agent_payouts"."amount_paise" > 0 or "agent_payouts"."note" is not null)
);
--> statement-breakpoint
ALTER TABLE "agent_payouts" ADD CONSTRAINT "agent_payouts_agent_id_agents_id_fk" FOREIGN KEY ("agent_id") REFERENCES "public"."agents"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "agent_payouts_agent_idx" ON "agent_payouts" USING btree ("agent_id","paid_on");--> statement-breakpoint
CREATE INDEX "agent_payouts_departure_idx" ON "agent_payouts" USING btree ("trip_slug","departure_id");