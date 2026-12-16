import { enforceRateLimit } from "@/lib/ai";
import { priceWithCoupon } from "@/lib/offers";

export const dynamic = "force-dynamic";

/** "Apply" on a coupon code in the booking panel. The checkout checks it again. */
export async function POST(request) {
  try {
    // Enough for real people trying a code or two; not for guessing codes.
    enforceRateLimit(request, "coupon", 30);
  } catch {
    return Response.json({ message: "Too many tries. Wait a few minutes." }, { status: 429 });
  }
  const body = await request.json().catch(() => null);
  if (!body?.code) return Response.json({ message: "Type a code." }, { status: 400 });
  const result = await priceWithCoupon({
    code: String(body.code),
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
