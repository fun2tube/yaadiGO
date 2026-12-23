import "server-only";

import { audit } from "@/lib/cms/audit";
import { getRecord } from "@/lib/cms/records";
import { PAYMENTS, paymentsFor, recordPayment } from "@/lib/crm/payments";
import { refundable } from "@/lib/crm/payment-register";
import { refundPayment } from "@/lib/crm/razorpay";

const rupees = (n) => `₹${Number(n).toLocaleString("en-IN")}`;
const duplicate = (error) => error?.code === "23505" || error?.cause?.code === "23505";

// Two taps on a slow phone must not send two part refunds.
const sending = new Set();

/**
 * Send money back on one online payment and write it in the ledger.
 * `quiet`: the customer is told in the cancellation message instead.
 */
export async function sendRefund({ paymentId, amount, reason, actor, request = null, quiet = false }) {
  if (sending.has(paymentId)) return { error: "This refund is already being sent." };
  sending.add(paymentId);
  try {
    const payment = await getRecord(PAYMENTS, paymentId);
    if (!payment) return { error: "No such payment.", status: 404 };
    const left = refundable(payment, await paymentsFor(payment.bookingId));
    if (left <= 0) return { error: "Nothing on this payment can be refunded online." };
    if (amount > left) return { error: `At most ${rupees(left)} can go back on this payment.` };

    const sent = await refundPayment({
      paymentId: payment.reference,
      amountPaise: Math.round(amount * 100),
      notes: { bookingId: String(payment.bookingId), by: String(actor?.name ?? actor?.email ?? "").slice(0, 80) },
    });
    if (sent.error || !sent.refund?.id) return { error: `Razorpay did not send the refund: ${sent.error ?? "no refund id"}` };

    await audit({ action: "payment.refunded", actor, target: { type: "booking", id: payment.bookingId }, detail: { amount, reason, payment: payment.reference, refund: sent.refund.id }, request });
    // Razorpay's own message may record it first; the unique refund id keeps it to one row.
    const recorded = await recordPayment({
      bookingId: payment.bookingId,
      amount,
      kind: "refund",
      method: payment.method,
      reference: sent.refund.id,
      note: `Razorpay refund of ${payment.reference}: ${reason}`,
      actor,
      fromGateway: true,
      quiet,
    }).catch((error) => {
      if (duplicate(error)) return {};
      throw error;
    });
    if (recorded.error) console.error(`[refund] ${sent.refund.id} sent but not recorded: ${recorded.error}`);
    return { bookingId: payment.bookingId, refund: { id: sent.refund.id, amount, status: sent.refund.status ?? null }, recorded: !recorded.error };
  } finally {
    sending.delete(paymentId);
  }
}

/** Send `amount` across a booking's online payments, newest first. Stops at the first refusal. */
export async function sendBookingRefund({ bookingId, amount, reason, actor, request }) {
  let left = Math.round(amount * 100) / 100;
  let sent = 0;
  for (const payment of await paymentsFor(bookingId)) {
    if (left <= 0) break;
    const can = Math.min(left, refundable(payment, await paymentsFor(bookingId)));
    if (can <= 0) continue;
    const result = await sendRefund({ paymentId: payment.id, amount: can, reason, actor, request, quiet: true });
    if (result.error) return { sent, error: result.error };
    sent = Math.round((sent + can) * 100) / 100;
    left = Math.round((left - can) * 100) / 100;
  }
  return { sent };
}
