import "server-only";

import { and, eq, sql } from "drizzle-orm";
import { requireDb } from "@/db";
import { LEDGER_ACCOUNTS, ledgerEntries } from "@/db/schema";

/**
 * The money journal (ledger_entries). Payments and agent payouts post
 * themselves through database triggers; this module is for everything else
 * (fees earned, lead wallet, corrections) and for reading balances.
 *
 * Sign: positive is a debit, negative a credit. A posting's lines must sum to
 * zero; the database checks that again at commit.
 */

export class JournalError extends Error {}

const REFS = ["bookingId", "paymentId", "payoutId", "agentId", "tripSlug", "departureId"];

function cleanLines(lines) {
  if (!Array.isArray(lines) || lines.length < 2) throw new JournalError("A posting needs at least two lines.");
  const out = lines.map((l, i) => {
    if (!LEDGER_ACCOUNTS.includes(l.account)) throw new JournalError(`Unknown account: ${l.account}`);
    if (!Number.isSafeInteger(l.paise) || l.paise === 0) throw new JournalError("Each line needs a whole, non-zero amount in paise.");
    const refs = Object.fromEntries(REFS.filter((r) => l[r] != null).map((r) => [r, String(l[r])]));
    return { line: i + 1, account: l.account, amountPaise: BigInt(l.paise), ...refs };
  });
  const total = out.reduce((s, l) => s + l.amountPaise, 0n);
  if (total !== 0n) throw new JournalError(`Posting does not balance (off by ${total} paise).`);
  return out;
}

/**
 * Add one posting. `key` makes it idempotent: posting the same key again
 * changes nothing and returns `{ duplicate: true }`. Pass `tx` to post inside
 * a caller's transaction.
 */
export async function post({ key, kind, lines, memo = null, by = null, reversalOf = null }, { tx } = {}) {
  const k = String(key ?? "").trim();
  if (!k) throw new JournalError("A posting needs a key.");
  if (!kind) throw new JournalError("A posting needs a kind.");
  const rows = cleanLines(lines).map((l) => ({ ...l, postingKey: k, kind, memo, createdByName: by, reversalOf }));
  const db = tx ?? requireDb();
  const saved = await db.insert(ledgerEntries).values(rows).onConflictDoNothing().returning({ id: ledgerEntries.id });
  if (saved.length === 0) return { key: k, duplicate: true };
  if (saved.length !== rows.length) throw new JournalError(`Posting ${k} was partly there already.`);
  return { key: k, duplicate: false };
}

/** The lines of one posting, in order. */
export async function posting(key, { tx } = {}) {
  const db = tx ?? requireDb();
  const rows = await db.select().from(ledgerEntries).where(eq(ledgerEntries.postingKey, key)).orderBy(ledgerEntries.line);
  return rows.map((r) => ({ ...r, amountPaise: Number(r.amountPaise) }));
}

/** Undo a posting with its mirror image. Once only. */
export async function reverse(key, { by, reason }, { tx } = {}) {
  const why = String(reason ?? "").trim();
  if (!why) throw new JournalError("Say why this is being reversed.");
  const lines = await posting(key, { tx });
  if (lines.length === 0) throw new JournalError("No such posting.");
  if (lines[0].kind === "reversal") throw new JournalError("A reversal can't be reversed; post a new entry.");
  return post(
    {
      key: `reversal:${key}`,
      kind: "reversal",
      reversalOf: key,
      memo: why,
      by,
      lines: lines.map((l) => ({ ...l, paise: -l.amountPaise })),
    },
    { tx }
  );
}

/**
 * Balance per account, optionally for one agent, departure or booking.
 * Returns plain numbers in paise; accounts with no lines are 0.
 */
export async function balances({ agentId, tripSlug, departureId, bookingId } = {}, { tx } = {}) {
  const db = tx ?? requireDb();
  const where = [];
  if (agentId) where.push(eq(ledgerEntries.agentId, agentId));
  if (tripSlug) where.push(eq(ledgerEntries.tripSlug, tripSlug));
  if (departureId) where.push(eq(ledgerEntries.departureId, departureId));
  if (bookingId) where.push(eq(ledgerEntries.bookingId, bookingId));
  const rows = await db
    .select({ account: ledgerEntries.account, total: sql`coalesce(sum(${ledgerEntries.amountPaise}), 0)` })
    .from(ledgerEntries)
    .where(where.length ? and(...where) : undefined)
    .groupBy(ledgerEntries.account);
  const out = Object.fromEntries(LEDGER_ACCOUNTS.map((a) => [a, 0]));
  for (const r of rows) out[r.account] = Number(r.total);
  return out;
}

/** True when every posting in the journal sums to zero. For checks and tests. */
export async function unbalancedPostings({ tx } = {}) {
  const db = tx ?? requireDb();
  const rows = await db
    .select({ key: ledgerEntries.postingKey, total: sql`sum(${ledgerEntries.amountPaise})` })
    .from(ledgerEntries)
    .groupBy(ledgerEntries.postingKey)
    .having(sql`sum(${ledgerEntries.amountPaise}) <> 0`);
  return rows.map((r) => ({ key: r.key, off: Number(r.total) }));
}
