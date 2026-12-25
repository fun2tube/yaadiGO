import "server-only";

import { getDestinations, getTrips } from "@/lib/cms/catalogue";
import { listMedia } from "@/lib/media-library";
import { media } from "@/lib/media";
import { rankTrips, tripCard, tripForQuote } from "@/lib/crm/quote-trips";

/** Published trips only: a draft or a sales-only trip is not on the website. */
async function published() {
  const [group, custom] = await Promise.all([getTrips(), getDestinations()]);
  return [...group.map((trip) => ({ kind: "group", trip })), ...custom.map((trip) => ({ kind: "customized", trip }))];
}

const cards = (entries, limit) => entries.slice(0, limit).map(({ kind, trip }) => tripCard(trip, kind, media));

/** Trips for a place, a name or a few words. */
export async function findTrips(text, { days = null, limit = 8 } = {}) {
  return cards(rankTrips(await published(), text, { days }), limit);
}

export async function publishedTripForQuote(kind, slug) {
  const found = (await published()).find((e) => e.kind === kind && e.trip.slug === slug);
  if (!found) return null;
  // Our own uploads can name a place too, so they count for the day photos.
  const uploads = (await listMedia({ uploadsOnly: true })).filter((m) => ["destination", "activity"].includes(m.category));
  return tripForQuote(found.trip, kind, [...media, ...uploads]);
}

const same = (a, b) => String(a ?? "").trim().toLowerCase() === String(b ?? "").trim().toLowerCase() && Boolean(String(a ?? "").trim());

/**
 * Where a new quotation starts. The trip the customer asked for by name is
 * filled in; anything less certain is only offered.
 */
export async function tripStartFor(lead, { days = null } = {}) {
  const all = await published();
  const asked = all.find((e) => (lead.packageSlug && e.trip.slug === lead.packageSlug) || same(e.trip.title, lead.destination));
  const suggested = cards(rankTrips(all, lead.destination, { days }), 6);
  // A plan the customer already saw from our planner is theirs; keep it.
  const trip = asked && !lead.itinerary?.days?.length ? await publishedTripForQuote(asked.kind, asked.trip.slug) : null;
  return { trip, suggested };
}
