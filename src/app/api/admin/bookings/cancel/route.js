import { revalidatePath } from "next/cache";
import { z } from "zod";
import { authorise } from "@/lib/cms/auth";
import "@/lib/crm";
import { audit } from "@/lib/cms/audit";
import { getBookingFor } from "@/lib/cms/bookings";
import { cancelBooking, declineCancel } from "@/lib/crm/cancel";
import { customerPaid } from "@/lib/crm/cancel-shared";
import { paymentsFor } from "@/lib/crm/payments";
import { sendBookingRefund } from "@/lib/crm/refund";
import { userCan } from "@/lib/crm/schema";

export const dynamic = "force-dynamic";

const reason = z.string().trim().min(3, "Write a note saying why.").max(300);
const Body = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("cancel"),
    bookingId: z.string().min(1).max(80),
    by: z.enum(["customer", "yaadigo"]),
    refund: z.number().min(0).max(100000000),
    // Send it through Razorpay in the same tap. Accounts and the owner only.
    send: z.boolean().default(false),
    reason,
  }),
  z.object({ action: z.literal("decline"), bookingId: z.string().min(1).max(80), reason }),
]);

const working = new Set();

/** The desk cancels a booking and refunds it in one go, or turns a customer's request down. */
export async function POST(request) {
  const { user, denied } = await authorise("bookings.write");
  if (denied) return denied;
  const parsed = Body.safeParse(await request.json().catch(() => ({})));
  if (!parsed.success) return Response.json({ message: parsed.error.issues[0]?.message ?? "That didn't look right." }, { status: 400 });
  const { action, bookingId } = parsed.data;
  if (working.has(bookingId)) return Response.json({ message: "This booking is already being cancelled." }, { status: 409 });
  working.add(bookingId);
  try {
    const booking = await getBookingFor(user, bookingId);
    if (!booking) return Response.json({ message: "No such booking." }, { status: 404 });

    if (action === "decline") {
      const done = await declineCancel(bookingId, { note: parsed.data.reason, actor: user });
      if (!done.ok) return Response.json({ message: done.message }, { status: 409 });
      await audit({ action: "booking.cancel_declined", actor: user, target: { type: "booking", id: bookingId }, detail: { reason: parsed.data.reason }, request });
      return Response.json({ ok: true });
    }

    const { by, refund, send } = parsed.data;
    if (booking.status === "cancelled") return Response.json({ message: "This booking is already cancelled." }, { status: 409 });
    if (booking.status === "completed") return Response.json({ message: "This trip is over. It can't be cancelled." }, { status: 409 });
    const paid = customerPaid(await paymentsFor(bookingId));
    if (refund > paid) return Response.json({ message: `They have paid ₹${paid.toLocaleString("en-IN")}. The refund can't be more.` }, { status: 409 });
    if (send && !userCan(user, "invoices.write")) return Response.json({ message: "Only accounts and the owner can send a refund." }, { status: 403 });

    // Money first: if Razorpay says no, nothing has changed and the desk can
    // cancel without sending.
    let sent = 0;
    let problem = null;
    if (send && refund > 0) {
      const result = await sendBookingRefund({ bookingId, amount: refund, reason: parsed.data.reason, actor: user, request });
      sent = result.sent;
      problem = result.error ?? null;
      if (problem && sent === 0) return Response.json({ message: `${problem} The booking is not cancelled yet.`, sendFailed: true }, { status: 409 });
    }
    const left = Math.max(0, Math.round((refund - sent) * 100) / 100);
    const result = await cancelBooking(bookingId, { by, refund: left, sent, reason: parsed.data.reason, actor: user });
    if (!result.ok) return Response.json({ message: result.message }, { status: 409 });
    await audit({ action: "booking.cancelled", actor: user, target: { type: "booking", id: bookingId }, detail: { by, refund, sent, reason: parsed.data.reason }, request });
    revalidatePath("/", "layout");
    return Response.json({ ok: true, sent, left, problem });
  } finally {
    working.delete(bookingId);
  }
}
