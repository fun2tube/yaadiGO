import { enforceRateLimit } from "@/lib/ai";
import { priceWithCoupon } from "@/lib/offers";

export const dynamic = "force-dynamic";

/**
 * "Apply" on a code in the booking panel, or (with no code) the automatic
 * deal the booking qualifies for. The checkout works it out again.
 */
export async function POST(request) {
  const body = await request.json().catch(() => null);
  if (!body) return Response.json({ message: "Nothing sent." }, { status: 400 });
  try {
    // Enough for real people trying a code or two; not for guessing codes.
    // The no-code deal check runs as people change seats, so it gets more room.
    if (body.code) enforceRateLimit(request, "coupon", 30);
    else enforceRateLimit(request, "deals", 120);
  } catch {
    return Response.json({ message: "Too many tries. Wait a few minutes." }, { status: 429 });
  }
  const result = await priceWithCoupon({
    code: body.code ? String(body.code) : "",
    tripSlug: body.tripSlug,
    departureId: body.departureId,
    sharingId: body.sharingId,
    pickupId: body.pickupId,
    travellers: body.travellers,
    phone: body.phone,
    payInFull: body.payInFull === true,
  });
  if (result.error) return Response.json({ message: result.error }, { status: 422 });
  return Response.json(result);
}
