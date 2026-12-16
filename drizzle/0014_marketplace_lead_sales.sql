CREATE TABLE "agent_wallet" (
	"id" text PRIMARY KEY NOT NULL,
	"agent_id" text NOT NULL,
	"credits" integer NOT NULL,
	"kind" text NOT NULL,
	"purchase_id" text,
	"paid_paise" bigint,
	"reference" text,
	"note" text,
	"recorded_by_name" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "agent_wallet_kind" CHECK ("agent_wallet"."kind" in ('topup', 'bonus', 'purchase', 'creditback', 'adjustment')),
	CONSTRAINT "agent_wallet_not_zero" CHECK ("agent_wallet"."credits" <> 0),
	CONSTRAINT "agent_wallet_sign" CHECK (("agent_wallet"."kind" = 'purchase') = ("agent_wallet"."credits" < 0) or "agent_wallet"."kind" = 'adjustment'),
	CONSTRAINT "agent_wallet_purchase_link" CHECK ("agent_wallet"."kind" not in ('purchase', 'creditback') or "agent_wallet"."purchase_id" is not null)
);
--> statement-breakpoint
CREATE TABLE "lead_listings" (
	"id" text PRIMARY KEY NOT NULL,
	"lead_id" text NOT NULL,
	"status" text DEFAULT 'listed' NOT NULL,
	"price_credits" integer NOT NULL,
	"max_buyers" integer NOT NULL,
	"first_name" text NOT NULL,
	"destination" text NOT NULL,
	"request" text NOT NULL,
	"first_look_agent_id" text,
	"first_look_until" timestamp with time zone,
	"listed_by_name" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "lead_listings_status" CHECK ("lead_listings"."status" in ('listed', 'withdrawn')),
	CONSTRAINT "lead_listings_price" CHECK ("lead_listings"."price_credits" > 0),
	CONSTRAINT "lead_listings_buyers" CHECK ("lead_listings"."max_buyers" between 1 and 10)
);
--> statement-breakpoint
CREATE TABLE "lead_purchases" (
	"id" text PRIMARY KEY NOT NULL,
	"listing_id" text NOT NULL,
	"agent_id" text NOT NULL,
	"price_credits" integer NOT NULL,
	"progress" text DEFAULT 'new' NOT NULL,
	"credit_reason" text,
	"credited_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "lead_purchases_progress" CHECK ("lead_purchases"."progress" in ('new', 'contacted', 'quoted', 'won', 'lost'))
);
--> statement-breakpoint
ALTER TABLE "agent_wallet" ADD CONSTRAINT "agent_wallet_agent_id_agents_id_fk" FOREIGN KEY ("agent_id") REFERENCES "public"."agents"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "agent_wallet" ADD CONSTRAINT "agent_wallet_purchase_id_lead_purchases_id_fk" FOREIGN KEY ("purchase_id") REFERENCES "public"."lead_purchases"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lead_listings" ADD CONSTRAINT "lead_listings_lead_id_leads_id_fk" FOREIGN KEY ("lead_id") REFERENCES "public"."leads"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lead_listings" ADD CONSTRAINT "lead_listings_first_look_agent_id_agents_id_fk" FOREIGN KEY ("first_look_agent_id") REFERENCES "public"."agents"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lead_purchases" ADD CONSTRAINT "lead_purchases_listing_id_lead_listings_id_fk" FOREIGN KEY ("listing_id") REFERENCES "public"."lead_listings"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lead_purchases" ADD CONSTRAINT "lead_purchases_agent_id_agents_id_fk" FOREIGN KEY ("agent_id") REFERENCES "public"."agents"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "agent_wallet_agent_idx" ON "agent_wallet" USING btree ("agent_id","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "lead_listings_one_live" ON "lead_listings" USING btree ("lead_id") WHERE "lead_listings"."status" = 'listed';--> statement-breakpoint
CREATE INDEX "lead_listings_status_idx" ON "lead_listings" USING btree ("status","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "lead_purchases_once" ON "lead_purchases" USING btree ("listing_id","agent_id");--> statement-breakpoint
CREATE INDEX "lead_purchases_agent_idx" ON "lead_purchases" USING btree ("agent_id","created_at");