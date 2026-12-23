import { policyById, refundShare } from "@/lib/partners/offers-shared";

/**
 * Cancelling, and the money that has to go back. Pure and browser-safe.
 *
 * A cancelled booking keeps one number: `keep`, what YaadiGo may hold on to.
 * What is still owed to the customer is then always "what they have paid, less
 * keep", so it stays right after a part refund or a payment that lands late.
 */

const DAY = 86_400_000;
const round = (n) => Math.round(n * 100) / 100;

/** Rupees the customer has paid and not had back. YaadiGo's own discount is not their money. */
export function customerPaid(payments = []) {
  return round(Math.max(0, payments.filter((p) => p.method !== "YaadiGo offer").reduce((sum, p) => sum + p.amount, 0)));
}

/** Whole days from `today` to the start, both YYYY-MM-DD. Null without a date. */
export function daysBefore(start, today) {
  const from = Date.parse(`${String(start ?? "").slice(0, 10)}T00:00:00Z`);
  const to = Date.parse(`${today}T00:00:00Z`);
  return Number.isFinite(from) && Number.isFinite(to) ? Math.round((from - to) / DAY) : null;
}

/**
 * What goes back if the CUSTOMER cancels today: the policy's share of what they
 * have PAID, not of the trip price, less what the payment company charged on it
 * (Pankaj, Dec 23; the rule on /refunds). `refund` is null when the trip has no
 * such policy, a custom trip for one: then the desk says. When YaadiGo calls a
 * trip off, everything goes back and none of this applies.
 */
export function customerRefund({ payments, policyId, start, today, charge = 0 }) {
  const paid = customerPaid(payments);
  const policy = policyById(policyId);
  const days = daysBefore(start, today);
  if (!policy || days === null) return { paid, refund: null, share: null, days, charge: 0 };
  const share = refundShare(policy, days);
  const before = round(paid * share);
  const taken = Math.min(before, Math.max(0, charge));
  return { paid, refund: Math.round(before - taken), share, days, before, charge: round(taken) };
}

/** A customer's request to cancel that nobody has answered yet. */
export function openCancelRequest(booking) {
  const c = booking?.cancellation;
  return c?.requestedAt && !c.declinedAt && !["cancelled", "completed"].includes(booking.status) ? c : null;
}

/** Rupees still to send back on a cancelled booking. */
export function refundOwed(booking, payments) {
  if (booking?.status !== "cancelled" || booking.cancellation?.keep == null) return 0;
  return round(Math.max(0, customerPaid(payments) - booking.cancellation.keep));
}

export const CANCELLED_BY = { customer: "the customer", yaadigo: "YaadiGo" };
