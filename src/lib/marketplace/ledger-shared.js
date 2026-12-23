import { payoutBreakdown } from "@/lib/partners/payout-tax";
import { noRefundFrom } from "@/lib/partners/offers-shared";

/**
 * The money on one partner departure, worked out from its bookings and the
 * payments recorded against them. Nothing here is stored: like seats, the
 * statement is derived, so it can never drift from the payments ledger.
 *
 * The rules (Pankaj, Dec 15, 2026, on a call):
 *   - YaadiGo's fee is set per trip with the agent: a percentage of the trip
 *     price, or a fixed amount per booking;
 *   - a traveller pays YaadiGo the booking amount, which is sized to cover
 *     that fee, and pays the agent the balance directly;
 *   - or the traveller pays the full price to YaadiGo. Then YaadiGo keeps its
 *     fee and sends the rest to the agent before the trip, once the agent's
 *     cancellation policy gives nothing back (no refund is owed after that);
 *   - booking amounts stay with YaadiGo until the trip has run; YaadiGo keeps
 *     its fee and settles any balance with the agent after the trip;
 *   - if the fees come to more than YaadiGo holds, the agent owes the
 *     difference, taken first from anything still to be sent to them.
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
 * is stated on every screen that uses it. `balanceDaysBefore` is only used
 * for a departure with no cancellation policy.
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

/** The day money paid in full can go to the agent: the no-refund day, before the start. */
export function fullPayReleaseOn(departure, settings = releaseSettings()) {
  const start = toTime(departure.start);
  const lastBefore = start - DAY;
  const from = noRefundFrom(departure.start, departure.policy);
  const at = from ? Math.min(toTime(from), lastBefore) : start - settings.balanceDaysBefore * DAY;
  return isoDay(at);
}

/**
 * @param departure    the live batch (start, end, policy)
 * @param bookings     bookings on this batch, each with `commissionBps` and
 *                     `commissionFixed` (rupees per booking, or null)
 * @param rates        from taxRatesFrom
 * @param gstStatus    the agent's
 * @param paidOut      { before, after } paise already paid to the agent
 */
export function departureStatement({ departure, bookings, rates = {}, gstStatus, paidOut = {}, settings = releaseSettings(), today }) {
  const missing = new Set();
  const byKind = new Map();
  const add = (line) => {
    const sum = byKind.get(line.kind) ?? { ...line, paise: 0 };
    sum.paise += line.paise;
    byKind.set(line.kind, sum);
  };

  const rows = bookings.filter(counts).map((b) => {
    const cancelled = b.status === "cancelled";
    // Money waiting to go back to the traveller is not the partner's to share.
    const held = Number(b.collected) || 0;
    const collected = paise(cancelled && b.cancellation?.keep != null ? Math.min(held, b.cancellation.keep) : held);
    const total = paise(b.total);
    // The fee is on the trip sold. On a cancelled booking only what was kept
    // counts, and a fixed fee is never more than that.
    const value = cancelled ? collected : total;
    const fixed = b.commissionFixed ? Math.min(paise(b.commissionFixed), cancelled ? collected : Infinity) : null;
    const full = !cancelled && total > 0 && collected >= total;
    let net = collected;
    const fees = {};
    if (value > 0) {
      const one = payoutBreakdown({ tripValuePaise: value, commissionBps: b.commissionBps, commissionPaise: fixed, rates, gstStatus });
      one.missing.forEach((m) => missing.add(m));
      for (const line of one.lines) if (line.kind !== "trip_value") add(line);
      for (const line of one.lines) if (line.kind !== "trip_value") fees[line.kind] = (fees[line.kind] ?? 0) - line.paise;
      net = collected + one.lines.filter((l) => l.kind !== "trip_value").reduce((s, l) => s + l.paise, 0);
    }
    return {
      id: b.id,
      reference: b.reference,
      name: b.name,
      phone: b.phone ?? null,
      travellers: Number(b.travellers) || 0,
      status: b.status,
      total,
      collected,
      direct: cancelled ? 0 : Math.max(0, total - collected),
      full,
      net,
      commissionBps: b.commissionBps,
      commissionFixed: b.commissionFixed ?? null,
      fees,
    };
  });

  const collected = rows.reduce((s, r) => s + r.collected, 0);
  const direct = rows.reduce((s, r) => s + r.direct, 0);
  const lines = [{ kind: "collected", label: "Paid to YaadiGo", paise: collected }, ...byKind.values()];
  const deductions = -[...byKind.values()].reduce((s, l) => s + l.paise, 0);
  const payout = collected - deductions;

  // Paid in full: sent before the trip. Booking amounts: settled after it.
  // A shortfall on the booking amounts is taken from the first part.
  const fullNet = rows.filter((r) => r.full).reduce((s, r) => s + r.net, 0);
  const heldNet = rows.filter((r) => !r.full).reduce((s, r) => s + r.net, 0);
  const before = Math.max(0, fullNet + Math.min(0, heldNet));
  const after = Math.max(0, heldNet);
  const owedByAgent = Math.max(0, -(fullNet + heldNet));

  const end = toTime(departure.end ?? departure.start);
  const tranches = [
    {
      kind: "before",
      label: "Paid in full, before the trip",
      dueOn: fullPayReleaseOn(departure, settings),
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

  // Where each booking's money stands, apart from the booking's own status:
  // unpaid → paid (held) → eligible (its part is due to the agent) → settled.
  const part = { before: tranches[0], after: tranches[1] };
  for (const r of rows) {
    const t = r.full ? part.before : part.after;
    r.moneyState =
      r.collected <= 0 ? "unpaid" : t.paid > 0 && t.owed === 0 ? "settled" : today && today >= t.dueOn ? "eligible" : "paid";
  }

  return {
    rows,
    lines,
    collected,
    direct,
    deductions,
    payout,
    owedByAgent,
    held: rows.filter((r) => !r.full).reduce((s, r) => s + r.collected, 0),
    tranches,
    missing: [...missing],
    travellers: rows.filter((r) => r.status !== "cancelled").reduce((s, r) => s + r.travellers, 0),
  };
}

/** What a missing setting means, in words for the screen. */
export const MONEY_STATES = {
  unpaid: "Not paid yet",
  paid: "Paid, held by YaadiGo",
  eligible: "Due to the agent",
  settled: "Sent to the agent",
};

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
  if (tranche.owed === 0) return { word: "Settled", tone: "good" };
  if (tranche.paid > 0) return { word: "Part settled", tone: "warn" };
  if (today && today > tranche.dueOn) return { word: "Late", tone: "danger" };
  if (tranche.due) return { word: "Due now", tone: "warn" };
  return { word: "Upcoming", tone: "muted" };
}

/**
 * What YaadiGo kept on one part of a departure, by kind, in paise: its
 * commission, the GST on it and any GST TCS. Booked to the journal when that
 * part is paid out in full, since that is when the held money is settled.
 */
export function trancheFees(statement, tranche) {
  const out = { commission: 0, commission_gst: 0, gst_tcs: 0 };
  for (const r of statement.rows) {
    if (r.full !== (tranche === "before")) continue;
    for (const [kind, paise] of Object.entries(r.fees ?? {})) out[kind] = (out[kind] ?? 0) + paise;
  }
  return out;
}

/** Journal lines that move fees out of held money, given what was booked before. */
export function feeRecognitionLines(fees, booked = {}) {
  const accountFor = { commission: "platform_fee", commission_gst: "gst_payable", gst_tcs: "tcs_payable" };
  const lines = [];
  let total = 0;
  for (const [kind, account] of Object.entries(accountFor)) {
    const delta = (fees[kind] ?? 0) - (booked[account] ?? 0);
    if (delta !== 0) {
      lines.push({ account, paise: -delta });
      total += delta;
    }
  }
  const out = [{ account: "traveller_held", paise: total }, ...lines].filter((l) => l.paise !== 0);
  return out.length >= 2 ? out : [];
}
