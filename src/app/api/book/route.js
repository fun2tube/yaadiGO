import { clientIp, makeBrake } from "@/lib/marketplace/brake";
import { findTicket, startCheckout } from "@/lib/marketplace/checkout";

export const dynamic = "force-dynamic";

const starts = makeBrake({ windowMs: 15 * 60_000, max: 6 });
const lookups = makeBrake({ windowMs: 15 * 60_000, max: 10 });

/**
 * POST { tripSlug, departureId, sharingId, pickupId, travellers, name, phone, email }
 *   starts an online checkout and answers { token, payUrl }.
 * POST { action: "find", reference, phone } answers { token } for My trips.
 */
export async function POST(request) {
  let body;
  try {
    body = await request.json();
  } catch {
    return Response.json(
      { message: "The request was empty." },
      { status: 400 },
    );
  }
  const ip = clientIp(request);

  try {
    if (body?.action === "find") {
      if (lookups.tooMany(ip))
        return Response.json(
          { message: "Too many tries. Wait fifteen minutes." },
          { status: 429 },
        );
      const found = await findTicket(body);
      if (!found) {
        lookups.note(ip);
        return Response.json(
          { message: "No booking matches that code and number." },
          { status: 404 },
        );
      }
      return Response.json({ token: found });
    }

    if (starts.tooMany(ip)) {
      return Response.json(
        {
          message: "Too many bookings started from here. Wait fifteen minutes.",
        },
        { status: 429 },
      );
    }
    const result = await startCheckout(body ?? {});
    if (result.problems)
      return Response.json({ problems: result.problems }, { status: 422 });
    if (result.error)
      return Response.json({ message: result.error }, { status: 409 });
    starts.note(ip);
    return Response.json(result);
  } catch (error) {
    console.error("[book]", error);
    return Response.json(
      { message: "Something went wrong on our side. Please try again." },
      { status: 500 },
    );
  }
}
