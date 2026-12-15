CREATE TABLE "ledger_entries" (
	"id" text PRIMARY KEY DEFAULT gen_random_uuid()::text NOT NULL,
	"posting_key" text NOT NULL,
	"line" integer NOT NULL,
	"kind" text NOT NULL,
	"account" text NOT NULL,
	"amount_paise" bigint NOT NULL,
	"booking_id" text,
	"payment_id" text,
	"payout_id" text,
	"agent_id" text,
	"trip_slug" text,
	"departure_id" text,
	"reversal_of" text,
	"memo" text,
	"created_by_name" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "ledger_entries_not_zero" CHECK ("ledger_entries"."amount_paise" <> 0),
	CONSTRAINT "ledger_entries_account" CHECK ("ledger_entries"."account" in ('gateway', 'bank', 'cash', 'traveller_held', 'agent_payable', 'agent_receivable', 'platform_fee', 'lead_wallet'))
);
--> statement-breakpoint
CREATE UNIQUE INDEX "ledger_entries_posting_line" ON "ledger_entries" USING btree ("posting_key","line");--> statement-breakpoint
CREATE INDEX "ledger_entries_account_idx" ON "ledger_entries" USING btree ("account","created_at");--> statement-breakpoint
CREATE INDEX "ledger_entries_booking_idx" ON "ledger_entries" USING btree ("booking_id");--> statement-breakpoint
CREATE INDEX "ledger_entries_agent_idx" ON "ledger_entries" USING btree ("agent_id","departure_id");--> statement-breakpoint
-- The journal is append-only: a mistake is fixed with a reversing posting.
CREATE OR REPLACE FUNCTION ledger_entries_no_change() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'ledger_entries can only be added to; post a reversal instead' USING ERRCODE = 'check_violation';
END;
$$ LANGUAGE plpgsql;
--> statement-breakpoint
CREATE TRIGGER ledger_entries_no_change BEFORE UPDATE OR DELETE ON ledger_entries
  FOR EACH ROW EXECUTE FUNCTION ledger_entries_no_change();
--> statement-breakpoint
-- Every posting sums to zero, checked when the transaction commits so its
-- lines can go in one at a time.
CREATE OR REPLACE FUNCTION ledger_entries_balanced() RETURNS trigger AS $$
DECLARE
  total bigint;
BEGIN
  SELECT coalesce(sum(amount_paise), 0) INTO total FROM ledger_entries WHERE posting_key = NEW.posting_key;
  IF total <> 0 THEN
    RAISE EXCEPTION 'posting % does not balance (off by % paise)', NEW.posting_key, total USING ERRCODE = 'check_violation';
  END IF;
  RETURN NULL;
END;
$$ LANGUAGE plpgsql;
--> statement-breakpoint
CREATE CONSTRAINT TRIGGER ledger_entries_balanced AFTER INSERT ON ledger_entries
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION ledger_entries_balanced();
--> statement-breakpoint
-- Where a payment's money sits: Razorpay (payments pay_…, refunds rfnd_…),
-- cash in hand, or the bank.
CREATE OR REPLACE FUNCTION ledger_money_account(method text, reference text) RETURNS text AS $$
  SELECT CASE
    WHEN reference LIKE 'pay\_%' OR reference LIKE 'rfnd\_%' THEN 'gateway'
    WHEN method = 'Cash' THEN 'cash'
    ELSE 'bank'
  END;
$$ LANGUAGE sql IMMUTABLE;
--> statement-breakpoint
-- A payment in: money arrives (debit) and is held for the traveller (credit).
-- A refund row is negative, so the same two lines run the other way.
CREATE OR REPLACE FUNCTION ledger_post_payment() RETURNS trigger AS $$
DECLARE
  k text := 'payment:' || NEW.id;
  b record;
BEGIN
  SELECT trip_slug, departure_id INTO b FROM bookings WHERE id = NEW.booking_id;
  INSERT INTO ledger_entries (posting_key, line, kind, account, amount_paise, booking_id, payment_id, trip_slug, departure_id, memo, created_by_name)
  VALUES
    (k, 1, CASE WHEN NEW.amount_paise < 0 THEN 'refund' ELSE 'payment' END, ledger_money_account(NEW.method, NEW.reference), NEW.amount_paise, NEW.booking_id, NEW.id, b.trip_slug, b.departure_id, NEW.reference, NEW.recorded_by_name),
    (k, 2, CASE WHEN NEW.amount_paise < 0 THEN 'refund' ELSE 'payment' END, 'traveller_held', -NEW.amount_paise, NEW.booking_id, NEW.id, b.trip_slug, b.departure_id, NEW.reference, NEW.recorded_by_name)
  ON CONFLICT (posting_key, line) DO NOTHING;
  RETURN NULL;
END;
$$ LANGUAGE plpgsql;
--> statement-breakpoint
CREATE TRIGGER payments_ledger_insert AFTER INSERT ON payments
  FOR EACH ROW EXECUTE FUNCTION ledger_post_payment();
--> statement-breakpoint
-- A payment row removed (or its booking deleted): reverse what it posted.
CREATE OR REPLACE FUNCTION ledger_reverse_payment() RETURNS trigger AS $$
BEGIN
  INSERT INTO ledger_entries (posting_key, line, kind, account, amount_paise, booking_id, payment_id, trip_slug, departure_id, reversal_of, memo)
  SELECT 'payment-removed:' || OLD.id, e.line, 'reversal', e.account, -e.amount_paise, e.booking_id, e.payment_id, e.trip_slug, e.departure_id, e.posting_key, 'payment row removed'
  FROM ledger_entries e WHERE e.posting_key = 'payment:' || OLD.id
  ON CONFLICT (posting_key, line) DO NOTHING;
  RETURN NULL;
END;
$$ LANGUAGE plpgsql;
--> statement-breakpoint
CREATE TRIGGER payments_ledger_delete AFTER DELETE ON payments
  FOR EACH ROW EXECUTE FUNCTION ledger_reverse_payment();
--> statement-breakpoint
-- A payout to an agent: the traveller money held is passed on (debit) and
-- leaves the bank (credit). A reversal row is negative and runs the other way.
CREATE OR REPLACE FUNCTION ledger_post_payout() RETURNS trigger AS $$
DECLARE
  k text := 'payout:' || NEW.id;
BEGIN
  INSERT INTO ledger_entries (posting_key, line, kind, account, amount_paise, payout_id, agent_id, trip_slug, departure_id, memo, created_by_name)
  VALUES
    (k, 1, 'payout', 'traveller_held', NEW.amount_paise, NEW.id, NEW.agent_id, NEW.trip_slug, NEW.departure_id, NEW.reference, NEW.recorded_by_name),
    (k, 2, 'payout', 'bank', -NEW.amount_paise, NEW.id, NEW.agent_id, NEW.trip_slug, NEW.departure_id, NEW.reference, NEW.recorded_by_name)
  ON CONFLICT (posting_key, line) DO NOTHING;
  RETURN NULL;
END;
$$ LANGUAGE plpgsql;
--> statement-breakpoint
CREATE TRIGGER agent_payouts_ledger_insert AFTER INSERT ON agent_payouts
  FOR EACH ROW EXECUTE FUNCTION ledger_post_payout();
--> statement-breakpoint
-- Money already recorded before the journal existed.
INSERT INTO ledger_entries (posting_key, line, kind, account, amount_paise, booking_id, payment_id, trip_slug, departure_id, memo, created_by_name, created_at)
SELECT 'payment:' || p.id, l.line, CASE WHEN p.amount_paise < 0 THEN 'refund' ELSE 'payment' END,
  CASE l.line WHEN 1 THEN ledger_money_account(p.method, p.reference) ELSE 'traveller_held' END,
  CASE l.line WHEN 1 THEN p.amount_paise ELSE -p.amount_paise END,
  p.booking_id, p.id, b.trip_slug, b.departure_id, p.reference, p.recorded_by_name, p.received_at
FROM payments p LEFT JOIN bookings b ON b.id = p.booking_id CROSS JOIN (VALUES (1), (2)) AS l(line)
ON CONFLICT (posting_key, line) DO NOTHING;
--> statement-breakpoint
INSERT INTO ledger_entries (posting_key, line, kind, account, amount_paise, payout_id, agent_id, trip_slug, departure_id, memo, created_by_name, created_at)
SELECT 'payout:' || p.id, l.line, 'payout',
  CASE l.line WHEN 1 THEN 'traveller_held' ELSE 'bank' END,
  CASE l.line WHEN 1 THEN p.amount_paise ELSE -p.amount_paise END,
  p.id, p.agent_id, p.trip_slug, p.departure_id, p.reference, p.recorded_by_name, p.created_at
FROM agent_payouts p CROSS JOIN (VALUES (1), (2)) AS l(line)
ON CONFLICT (posting_key, line) DO NOTHING;
