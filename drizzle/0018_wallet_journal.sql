-- Lead credits post to the money journal. One credit is one rupee.
-- Line 1 is the other side (bank for a paid top-up, platform_fee for
-- everything else); line 2 is lead_wallet, the credits YaadiGo owes agents.
CREATE OR REPLACE FUNCTION ledger_post_wallet() RETURNS trigger AS $$
DECLARE
  k text := 'wallet:' || NEW.id;
  amt bigint := NEW.credits::bigint * 100;
BEGIN
  INSERT INTO ledger_entries (posting_key, line, kind, account, amount_paise, agent_id, memo, created_by_name)
  VALUES
    (k, 1, 'lead_' || NEW.kind, CASE WHEN NEW.kind = 'topup' THEN 'bank' ELSE 'platform_fee' END, amt, NEW.agent_id, coalesce(NEW.reference, NEW.note), NEW.recorded_by_name),
    (k, 2, 'lead_' || NEW.kind, 'lead_wallet', -amt, NEW.agent_id, coalesce(NEW.reference, NEW.note), NEW.recorded_by_name)
  ON CONFLICT (posting_key, line) DO NOTHING;
  RETURN NULL;
END;
$$ LANGUAGE plpgsql;
--> statement-breakpoint
CREATE TRIGGER agent_wallet_to_ledger AFTER INSERT ON agent_wallet
  FOR EACH ROW EXECUTE FUNCTION ledger_post_wallet();
--> statement-breakpoint
INSERT INTO ledger_entries (posting_key, line, kind, account, amount_paise, agent_id, memo, created_by_name, created_at)
SELECT 'wallet:' || w.id, l.line, 'lead_' || w.kind,
  CASE l.line WHEN 2 THEN 'lead_wallet' WHEN 1 THEN CASE WHEN w.kind = 'topup' THEN 'bank' ELSE 'platform_fee' END END,
  CASE l.line WHEN 1 THEN w.credits::bigint * 100 ELSE -w.credits::bigint * 100 END,
  w.agent_id, coalesce(w.reference, w.note), w.recorded_by_name, w.created_at
FROM agent_wallet w CROSS JOIN (VALUES (1), (2)) AS l(line)
ON CONFLICT (posting_key, line) DO NOTHING;
