import "server-only";

import { and, eq, gte, lt, sql } from "drizzle-orm";
import { requireDb } from "@/db";
import { ledgerEntries, seatHolds } from "@/db/schema";

/**
 * The marketplace's numbers for a period, read from the money journal so they
 * agree with the books: fees earned, lead sales, credits bought, what was paid
 * out to agents, and what YaadiGo holds right now. Rupees out.
 */
export async function marketplaceReport({ since, until }) {
  const db = requireDb();
  const inPeriod = and(gte(ledgerEntries.createdAt, since), lt(ledgerEntries.createdAt, until));
  const [byKind, held, seats] = await Promise.all([
    db
      .select({ kind: ledgerEntries.kind, account: ledgerEntries.account, paise: sql`sum(${ledgerEntries.amountPaise})`.mapWith(Number) })
      .from(ledgerEntries)
      .where(inPeriod)
      .groupBy(ledgerEntries.kind, ledgerEntries.account),
    db
      .select({ account: ledgerEntries.account, paise: sql`sum(${ledgerEntries.amountPaise})`.mapWith(Number) })
      .from(ledgerEntries)
      .where(sql`${ledgerEntries.account} in ('traveller_held', 'lead_wallet', 'gst_payable', 'tcs_payable')`)
      .groupBy(ledgerEntries.account),
    db
      .select({ bookings: sql`count(*)`.mapWith(Number), seats: sql`coalesce(sum(${seatHolds.seats}), 0)`.mapWith(Number) })
      .from(seatHolds)
      .where(and(eq(seatHolds.kind, "checkout"), eq(seatHolds.status, "converted"), gte(seatHolds.convertedAt, since), lt(seatHolds.convertedAt, until))),
  ]);
  const pick = (kind, account) => byKind.filter((r) => (Array.isArray(kind) ? kind.includes(r.kind) : r.kind === kind) && r.account === account).reduce((s, r) => s + r.paise, 0);
  const balance = (account) => held.find((r) => r.account === account)?.paise ?? 0;
  const rupees = (p) => Math.round(p) / 100;
  return {
    onlineBookings: seats[0]?.bookings ?? 0,
    seatsSold: seats[0]?.seats ?? 0,
    // Credits to income are negative in the journal; shown positive here.
    feesEarned: rupees(-pick("fee", "platform_fee")),
    leadSales: rupees(-pick(["lead_purchase", "lead_creditback", "lead_adjustment"], "platform_fee")),
    creditsBought: rupees(pick("lead_topup", "bank")),
    paidOut: rupees(-pick("payout", "bank")),
    heldForTravellers: rupees(-balance("traveller_held")),
    creditsUnspent: rupees(-balance("lead_wallet")),
    taxOwed: rupees(-(balance("gst_payable") + balance("tcs_payable"))),
  };
}
