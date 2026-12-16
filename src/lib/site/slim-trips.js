import { getImage } from "@/lib/media";

/**
 * What the chat and the leaving-soon board need from a trip, and nothing
 * else: these go to the browser, so itineraries and inclusions stay behind.
 * Only dates someone can book today (the catalogue sets `bookable`).
 */
export function slimTrip(tour) {
  const img = !tour.cardImageHidden ? getImage(tour.cardImageId || tour.coverImageId || tour.slug) : null;
  return {
    slug: tour.slug,
    title: tour.title,
    destination: tour.destination,
    theme: tour.theme,
    region: tour.region,
    duration: tour.duration,
    price: tour.price,
    advanceAmount: tour.advanceAmount ?? null,
    photo: img?.src ?? null,
    photoAlt: img?.alt ?? tour.title,
    departures: (tour.departures ?? [])
      .filter((d) => d.bookable)
      .map((d) => ({ id: d.id, start: d.start, end: d.end, price: d.price, seatsLeft: d.seatsLeft }))
      .sort((a, b) => a.start.localeCompare(b.start)),
  };
}

export function slimDestination(d) {
  return { slug: d.slug, name: d.name ?? d.title, destination: d.destination ?? "" };
}
