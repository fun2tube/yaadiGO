import { revalidatePath } from "next/cache";
import "@/lib/crm";
import { clientIp, createBrake } from "@/lib/partners/http";
import { getTicket } from "@/lib/marketplace/checkout";
import { cancelBooking, cancelQuote } from "@/lib/crm/cancel";

export const dynamic = "force-dynamic";

const wrong = createBrake({ windowMs: 15 * 60_000, max: 6 });

/**
 * POST { token, phone, refund } cancels the traveller's own booking.
 *
 * The ticket link gets forwarded to friends, so the link alone is not enough:
 * the mobile number on the booking has to be typed too. `refund` is what the
 * page showed; if the day has turned and the amount changed, they are asked again.
 */
export async function POST(request) {
  const body = await request.json().catch(() => ({}));
  const ip = clientIp(request) ?? "unknown";
  if (wrong.blocked(ip)) return Response.json({ message: "Too many tries. Wait fifteen minutes." }, { status: 429 });
  try {
    const ticket = await getTicket(String(body?.token ?? ""));
    if (!ticket) return Response.json({ message: "No such booking." }, { status: 404 });
    const { booking, state } = ticket;
    if (state === "cancelled") return Response.json({ ok: true, already: true });
    if (state !== "confirmed") return Response.json({ message: "This booking can't be cancelled here. Message us on WhatsApp." }, { status: 409 });

    const last10 = (v) => String(v ?? "").replace(/\D/g, "").slice(-10);
    if (last10(body.phone).length !== 10 || last10(body.phone) !== last10(booking.phone)) {
      wrong.hit(ip);
      return Response.json({ message: "That isn't the mobile number on this booking." }, { status: 403 });
    }
    const quote = await cancelQuote(booking);
    if (quote.refund === null || quote.days === null || quote.days < 1) {
      return Response.json({ message: "The trip is starting, so it can't be cancelled here. Call us." }, { status: 409 });
    }
    if (Number(body.refund) !== quote.refund) {
      return Response.json({ message: `The refund is now ₹${quote.refund.toLocaleString("en-IN")}. Check it and press again.`, refund: quote.refund }, { status: 409 });
    }
    const result = await cancelBooking(booking.id, { by: "customer", refund: quote.refund, reason: "From their ticket page." });
    if (!result.ok) return Response.json({ message: result.message }, { status: 409 });
    revalidatePath("/", "layout");
    return Response.json({ ok: true, refund: quote.refund });
  } catch (error) {
    console.error("[book/cancel]", error);
    return Response.json({ message: "Something went wrong on our side. Please try again." }, { status: 500 });
  }
}
