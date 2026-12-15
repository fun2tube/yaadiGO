import { payoutBreakdown } from "@/lib/partners/payout-tax";

/**
 * The money on one partner departure, worked out from its bookings and the
 * payments recorded against them. Nothing here is stored: like seats, the
 * statement is derived, so it can never drift from the payments ledger.
 *
 * The rules (agreed Dec 15, 2026):
 *   - travellers pay YaadiGo: the booking amount online, the balance later;
 *   - YaadiGo keeps its commission (and GST on it, and TCS if the CA says so);
 *   - the balances go to the agent before the trip leaves;
 *   - the booking amounts stay with YaadiGo until the trip has run, as the
 *     traveller's protection, and go to the agent after it.
 *
 * Deductions come out of the first release, and only what does not fit
 * there comes out of the second.
 *
 * Money is integer paise; bookings and payments arrive in rupees, as the
 * record layer serves them, and are converted here once.
 */

const DAY = 86_400_000;
const toTime = (iso) => Date.parse(`${String(iso).slice(0, 10)}T00:00:00Z`);
const isoDay = (time) => new Date(time).toISOString().slice(0, 10);
export const paise = (rupees) => Math.round((Number(rupees) || 0) * 100);

/**
 * When each part is released. Settings, not facts: the release days are
 * YaadiGo's to choose, so they come from the environment with a default that
 * is stated on every screen that uses it.
 */
export function releaseSettings(source = {}) {
  const days = (value, fallback) => {
    const n = Number(value);
    return value !== undefined && value !== "" && Number.isInteger(n) && n >= 0 && n <= 30 ? n : fallback;
  };
  return {
    balanceDaysBefore: days(source.YAADIGO_BALANCE_RELEASE_DAYS_BEFORE, 2),
    heldDaysAfter: days(source.YAADIGO_HELD_RELEASE_DAYS_AFTER, 2),
  };
}

/** Bookings that count: money moved on them, or they hold seats. */
const counts = (booking) =>
  (booking.collected ?? 0) !== 0 || (booking.status !== "cancelled" && booking.status !== "requested");

/**
 * @param departure    the live batch (start, end)
 * @param bookings     bookings on this batch, each with `commissionBps`
 * @param rates        from taxRatesFrom
 * @param gstStatus    the agent's
 * @param paidOut      { before, after } paise already paid to the agent
 */
export function departureStatement({ departure, bookings, rates = {}, gstStatus, paidOut = {}, settings = releaseSettings(), today }) {
  const rows = bookings.filter(counts).map((b) => {
    const collected = paise(b.collected);
    // The booking amount part of what came in, never more than came in.
    const held = Math.max(0, Math.min(collected, paise(b.advance)));
    return {
      id: b.id,
      reference: b.reference,
      name: b.name,
      travellers: Number(b.travellers) || 0,
      status: b.status,
      total: paise(b.total),
      collected,
      held,
      balance: collected - held,
      commissionBps: b.commissionBps,
    };
  });

  // One breakdown per booking, at that booking's commission, then summed
  // line by line, so a commission changed mid-sale is honoured per seat.
  const byKind = new Map();
  const missing = new Set();
  for (const row of rows) {
    if (row.collected === 0) continue;
    const one = payoutBreakdown({ tripValuePaise: row.collected, commissionBps: row.commissionBps, rates, gstStatus });
    one.missing.forEach((m) => missing.add(m));
    for (const line of one.lines) {
      const sum = byKind.get(line.kind) ?? { ...line, paise: 0 };
      sum.paise += line.paise;
      byKind.set(line.kind, sum);
    }
  }
  const lines = [...byKind.values()];
  const collected = rows.reduce((s, r) => s + r.collected, 0);
  const heldTotal = rows.reduce((s, r) => s + r.held, 0);
  const deductions = -lines.filter((l) => l.kind !== "trip_value").reduce((s, l) => s + l.paise, 0);
  const payout = collected - deductions;

  const balanceGross = collected - heldTotal;
  const before = Math.max(0, balanceGross - deductions);
  const after = payout - before;

  const start = toTime(departure.start);
  const end = toTime(departure.end ?? departure.start);
  const tranches = [
    {
      kind: "before",
      label: "Balances, before the trip",
      dueOn: isoDay(start - settings.balanceDaysBefore * DAY),
      paise: before,
      paid: paidOut.before ?? 0,
    },
    {
      kind: "after",
      label: "Booking amounts, after the trip",
      dueOn: isoDay(end + settings.heldDaysAfter * DAY),
      paise: after,
      paid: paidOut.after ?? 0,
    },
  ].map((t) => ({
    ...t,
    owed: Math.max(0, t.paise - t.paid),
    due: today ? t.paise - t.paid > 0 && today >= t.dueOn : false,
  }));

  return {
    rows,
    lines,
    collected,
    deductions,
    payout,
    held: heldTotal,
    tranches,
    missing: [...missing],
    travellers: rows.filter((r) => r.status !== "cancelled").reduce((s, r) => s + r.travellers, 0),
  };
}

/** What a missing setting means, in words for the screen. */
export const MISSING_LABELS = {
  agentGst: "The agent's GST status isn't set, so payouts wait.",
  commissionGstRate: "The GST rate on commission isn't set yet (for your CA), so payouts wait.",
};

/** Paise as rupees on screen: ₹12,450, or ₹12,450.50 when there are paise. */
export function inr(paiseValue) {
  const rupees = Math.round(paiseValue) / 100;
  const digits = Number.isInteger(rupees) ? 0 : 2;
  const text = Math.abs(rupees).toLocaleString("en-IN", { minimumFractionDigits: digits, maximumFractionDigits: digits });
  return `${rupees < 0 ? "−" : ""}₹${text}`;
}

/** Where one part of a payout stands, in a word and a tone for its chip. */
export function trancheState(tranche, today) {
  if (tranche.paise <= 0) return { word: "Nothing yet", tone: "muted" };
  if (tranche.owed === 0) return { word: "Paid", tone: "good" };
  if (tranche.paid > 0) return { word: "Part paid", tone: "warn" };
  if (today && today > tranche.dueOn) return { word: "Late", tone: "danger" };
  if (tranche.due) return { word: "Due now", tone: "warn" };
  return { word: "Upcoming", tone: "muted" };
}
