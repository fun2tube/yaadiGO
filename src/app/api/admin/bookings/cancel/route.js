import { revalidatePath } from "next/cache";
import { z } from "zod";
import { authorise } from "@/lib/cms/auth";
import "@/lib/crm";
import { audit } from "@/lib/cms/audit";
import { getBookingFor } from "@/lib/cms/bookings";
import { cancelBooking } from "@/lib/crm/cancel";
import { customerPaid } from "@/lib/crm/cancel-shared";
import { paymentsFor } from "@/lib/crm/payments";

export const dynamic = "force-dynamic";

const Body = z.object({
  bookingId: z.string().min(1).max(80),
  by: z.enum(["customer", "yaadigo"]),
  refund: z.number().min(0).max(100000000),
  reason: z.string().trim().min(3, "Say why, for the record.").max(300),
});

/** The desk cancels a booking and settles what goes back. Sending it is accounts' step, on Payments. */
export async function POST(request) {
  const { user, denied } = await authorise("bookings.write");
  if (denied) return denied;
  const parsed = Body.safeParse(await request.json().catch(() => ({})));
  if (!parsed.success) return Response.json({ message: parsed.error.issues[0]?.message ?? "That didn't look right." }, { status: 400 });
  const { bookingId, by, refund, reason } = parsed.data;
  if (!(await getBookingFor(user, bookingId))) return Response.json({ message: "No such booking." }, { status: 404 });
  const paid = customerPaid(await paymentsFor(bookingId));
  if (refund > paid) return Response.json({ message: `They have paid ₹${paid.toLocaleString("en-IN")}. The refund can't be more.` }, { status: 409 });

  const result = await cancelBooking(bookingId, { by, refund, reason, actor: user });
  if (!result.ok) return Response.json({ message: result.message }, { status: 409 });
  if (!result.already) await audit({ action: "booking.cancelled", actor: user, target: { type: "booking", id: bookingId }, detail: { by, refund, reason }, request });
  revalidatePath("/", "layout");
  return Response.json({ ok: true, refund });
}
