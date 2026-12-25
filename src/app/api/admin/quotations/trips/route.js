import { authorise } from "@/lib/cms/auth";
import { findTrips, publishedTripForQuote } from "@/lib/crm/quote-trip-search";

export const dynamic = "force-dynamic";

/**
 * Published trips for the quotation builder. Reading only.
 *
 * GET ?q=gulmarg&days=6     trips that go there
 * GET ?kind=group&slug=…    one trip's days, photos and inclusions, to copy
 */
export async function GET(request) {
  const { denied } = await authorise("quotations.write");
  if (denied) return denied;

  const params = new URL(request.url).searchParams;
  const slug = params.get("slug");
  if (slug) {
    const trip = await publishedTripForQuote(params.get("kind"), slug);
    if (!trip) return Response.json({ message: "That trip isn't on the website any more." }, { status: 404 });
    return Response.json({ trip });
  }
  const q = String(params.get("q") ?? "").slice(0, 120);
  return Response.json({ trips: await findTrips(q, { days: Number(params.get("days")) || null }) });
}
