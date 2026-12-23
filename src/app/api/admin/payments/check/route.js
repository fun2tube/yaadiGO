import { z } from "zod";
import { authorise } from "@/lib/cms/auth";
import "@/lib/crm";
import { getBookingFor } from "@/lib/cms/bookings";
import { checkBookingPayments } from "@/lib/crm/razorpay-check";

export const dynamic = "force-dynamic";

/** Has this booking's link or QR been paid? Asks Razorpay and records what it finds. */
export async function POST(request) {
  const { user, denied } = await authorise("bookings.read");
  if (denied) return denied;
  const parsed = z.object({ bookingId: z.string().min(1).max(80) }).safeParse(await request.json().catch(() => ({})));
  if (!parsed.success || !(await getBookingFor(user, parsed.data.bookingId))) return Response.json({ message: "No such booking." }, { status: 404 });
  return Response.json(await checkBookingPayments(parsed.data.bookingId));
}
