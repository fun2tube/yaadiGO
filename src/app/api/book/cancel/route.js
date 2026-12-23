import "@/lib/crm";
import { clientIp, createBrake } from "@/lib/partners/http";
import { getTicket } from "@/lib/marketplace/checkout";
import { requestCancel } from "@/lib/crm/cancel";

export const dynamic = "force-dynamic";

const wrong = createBrake({ windowMs: 15 * 60_000, max: 6 });

/**
 * POST { token, phone, reason }: the traveller asks to cancel their booking.
 * Nothing is cancelled here. The desk sees it, decides, and cancels and
 * refunds in one tap (Pankaj, Dec 23).
 *
 * The ticket link gets forwarded to friends, so the link alone is not enough:
 * the mobile number on the booking has to be typed too.
 */
export async function POST(request) {
  const body = await request.json().catch(() => ({}));
  const ip = clientIp(request) ?? "unknown";
  if (wrong.blocked(ip)) return Response.json({ message: "Too many tries. Wait fifteen minutes." }, { status: 429 });
  try {
    const ticket = await getTicket(String(body?.token ?? ""));
    if (!ticket) return Response.json({ message: "No such booking." }, { status: 404 });
    if (ticket.state !== "confirmed") return Response.json({ message: "This booking can't be cancelled here. Message us on WhatsApp." }, { status: 409 });

    const last10 = (v) => String(v ?? "").replace(/\D/g, "").slice(-10);
    if (last10(body.phone).length !== 10 || last10(body.phone) !== last10(ticket.booking.phone)) {
      wrong.hit(ip);
      return Response.json({ message: "That isn't the mobile number on this booking." }, { status: 403 });
    }
    const reason = String(body.reason ?? "").trim().slice(0, 300);
    if (reason.length < 3) return Response.json({ message: "Tell us why you want to cancel." }, { status: 422 });
    const result = await requestCancel(ticket.booking.id, { reason });
    return result.ok ? Response.json({ ok: true }) : Response.json({ message: result.message }, { status: 409 });
  } catch (error) {
    console.error("[book/cancel]", error);
    return Response.json({ message: "Something went wrong on our side. Please try again." }, { status: 500 });
  }
}
