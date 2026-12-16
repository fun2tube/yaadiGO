ALTER TABLE "agent_wallet" ADD COLUMN "value_paise" bigint;--> statement-breakpoint
ALTER TABLE "lead_listings" ADD COLUMN "travel_month" text;--> statement-breakpoint
ALTER TABLE "lead_listings" ADD COLUMN "group_size" integer;--> statement-breakpoint
ALTER TABLE "lead_listings" ADD COLUMN "budget_band" text;--> statement-breakpoint
ALTER TABLE "lead_listings" ADD COLUMN "trip_type" text;--> statement-breakpoint
ALTER TABLE "lead_listings" ADD COLUMN "source" text;--> statement-breakpoint
ALTER TABLE "lead_listings" ADD COLUMN "verified_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "leads" ADD COLUMN "verification" jsonb;--> statement-breakpoint
ALTER TABLE "agent_wallet" ADD CONSTRAINT "agent_wallet_value_sign" CHECK ("agent_wallet"."value_paise" is null or "agent_wallet"."value_paise" = 0 or ("agent_wallet"."value_paise" > 0) = ("agent_wallet"."credits" > 0));--> statement-breakpoint
-- Lead credits now come in packs, so a credit is worth what the agent paid
-- for it rather than a fixed rupee. The journal posts value_paise when it is
-- set (older rows keep ₹1 a credit), and posts nothing for a zero value,
-- such as a bonus credit spent.
CREATE OR REPLACE FUNCTION ledger_post_wallet() RETURNS trigger AS $$
DECLARE
  k text := 'wallet:' || NEW.id;
  amt bigint := coalesce(NEW.value_paise, NEW.credits::bigint * 100);
BEGIN
  IF amt = 0 THEN
    RETURN NULL;
  END IF;
  INSERT INTO ledger_entries (posting_key, line, kind, account, amount_paise, agent_id, memo, created_by_name)
  VALUES
    (k, 1, 'lead_' || NEW.kind, CASE WHEN NEW.kind = 'topup' THEN 'bank' ELSE 'platform_fee' END, amt, NEW.agent_id, coalesce(NEW.reference, NEW.note), NEW.recorded_by_name),
    (k, 2, 'lead_' || NEW.kind, 'lead_wallet', -amt, NEW.agent_id, coalesce(NEW.reference, NEW.note), NEW.recorded_by_name)
  ON CONFLICT (posting_key, line) DO NOTHING;
  RETURN NULL;
END;
$$ LANGUAGE plpgsql;
