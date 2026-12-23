import { z } from "zod";
import { authorise } from "@/lib/cms/auth";
import "@/lib/crm";
import { getRecord } from "@/lib/cms/records";
import { BOOKINGS } from "@/lib/cms/bookings";
import { PAYMENTS } from "@/lib/crm/payments";
import { cancelBooking } from "@/lib/crm/cancel";
import { sendRefund } from "@/lib/crm/refund";

export const dynamic = "force-dynamic";

const Body = z.object({
  paymentId: z.string().min(1).max(80),
  amount: z.number().positive().max(100000000),
  reason: z.string().trim().min(3, "Say why, for the record.").max(300),
  // A refund means the trip is off, unless the desk says otherwise.
  cancel: z.boolean().default(true),
});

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

  const payment = await getRecord(PAYMENTS, paymentId);
  const booking = payment ? await getRecord(BOOKINGS, payment.bookingId) : null;
  const cancels = cancel && booking && booking.status !== "cancelled";
  const result = await sendRefund({ paymentId, amount, reason, actor: user, request, quiet: Boolean(cancels) });
  if (result.error) return Response.json({ message: result.error }, { status: result.status ?? 409 });

  // The money has gone, so a problem here is told, never thrown.
  const cancelled = cancels
    ? await cancelBooking(booking.id, { by: "customer", sent: amount, reason, actor: user }).catch((error) => ({ ok: false, message: String(error?.message ?? error) }))
    : null;
  if (cancelled && !cancelled.ok) console.error(`[refund] ${booking.id} not cancelled: ${cancelled.message}`);
  return Response.json({ cancelled: cancelled?.ok ?? false, refund: result.refund, recorded: result.recorded });
}
