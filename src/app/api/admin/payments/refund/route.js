import { z } from "zod";
import { authorise } from "@/lib/cms/auth";
import "@/lib/crm";
import { audit } from "@/lib/cms/audit";
import { getRecord } from "@/lib/cms/records";
import { PAYMENTS, paymentsFor, recordPayment } from "@/lib/crm/payments";
import { refundable } from "@/lib/crm/payment-register";
import { cancelBooking } from "@/lib/crm/cancel";
import { refundPayment } from "@/lib/crm/razorpay";
import { isUniqueViolation } from "@/lib/crm/razorpay-webhook";

export const dynamic = "force-dynamic";

const Body = z.object({
  paymentId: z.string().min(1).max(80),
  amount: z.number().positive().max(100000000),
  reason: z.string().trim().min(3, "Say why, for the record.").max(300),
  // A refund means the trip is off, unless the desk says otherwise.
  cancel: z.boolean().default(true),
});

// Two taps on a slow phone must not send two part refunds.
const sending = new Set();

/**
 * Send money back through Razorpay to whoever paid online. Accounts and the
 * owner only. "Record a payment → Refund" stays for refunds already paid by
 * hand; this one moves the money.
 */
export async function POST(request) {
  const { user, denied } = await authorise("invoices.write");
  if (denied) return denied;
  const parsed = Body.safeParse(await request.json().catch(() => ({})));
  if (!parsed.success) return Response.json({ message: parsed.error.issues[0]?.message ?? "That didn't look right." }, { status: 400 });
  const { paymentId, amount, reason, cancel } = parsed.data;

  if (sending.has(paymentId)) return Response.json({ message: "This refund is already being sent." }, { status: 409 });
  sending.add(paymentId);
  try {
    const payment = await getRecord(PAYMENTS, paymentId);
    if (!payment) return Response.json({ message: "No such payment." }, { status: 404 });
    const left = refundable(payment, await paymentsFor(payment.bookingId));
    if (left <= 0) return Response.json({ message: "Nothing on this payment can be refunded online." }, { status: 409 });
    if (amount > left) return Response.json({ message: `At most ₹${left.toLocaleString("en-IN")} can go back on this payment.` }, { status: 409 });

    const sent = await refundPayment({
      paymentId: payment.reference,
      amountPaise: Math.round(amount * 100),
      notes: { bookingId: String(payment.bookingId), by: String(user.name ?? user.email).slice(0, 80) },
    });
    if (sent.error || !sent.refund?.id) return Response.json({ message: `Razorpay did not send the refund: ${sent.error ?? "no refund id"}` }, { status: 409 });

    await audit({ action: "payment.refunded", actor: user, target: { type: "booking", id: payment.bookingId }, detail: { amount, reason, payment: payment.reference, refund: sent.refund.id }, request });
    // Razorpay's own message may record it first; the unique refund id keeps it to one row.
    const recorded = await recordPayment({
      bookingId: payment.bookingId,
      amount,
      kind: "refund",
      method: payment.method,
      reference: sent.refund.id,
      note: `Razorpay refund of ${payment.reference}: ${reason}`,
      actor: user,
      fromGateway: true,
    }).catch((error) => {
      if (isUniqueViolation(error)) return {};
      throw error;
    });
    if (recorded.error) console.error(`[refund] ${sent.refund.id} sent but not recorded: ${recorded.error}`);
    // The money has gone, so a problem here is told, never thrown.
    const cancelled = cancel
      ? await cancelBooking(payment.bookingId, { by: "customer", refund: 0, sent: amount, reason, actor: user }).catch((error) => ({ ok: false, message: String(error?.message ?? error) }))
      : null;
    if (cancelled && !cancelled.ok) console.error(`[refund] ${payment.bookingId} not cancelled: ${cancelled.message}`);
    return Response.json({ cancelled: cancelled?.ok ?? false, refund: { id: sent.refund.id, amount, status: sent.refund.status ?? null }, recorded: !recorded.error });
  } finally {
    sending.delete(paymentId);
  }
}
