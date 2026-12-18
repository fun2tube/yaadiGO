import { SITE_URL, SITE_NAME } from "@/lib/site";
import { ratingSummary } from "@/lib/reviews/shared";

// Structured data for a fixed-departure trip page.
//
// One Offer per departure the site can still sell, so a search engine sees the
// real dates, prices and whether seats are left, not one "from" price. Closed,
// past and cancelled batches are left out: advertising them would promise a
// seat nobody can book. When nothing is open the trip still carries a single
// SoldOut offer at its last price, which is what the page itself shows.

const AVAILABILITY = {
  available: "https://schema.org/InStock",
  filling: "https://schema.org/LimitedAvailability",
};

const isoDate = (value) => String(value ?? "").slice(0, 10);

export function departureOffers(tour) {
  const url = `${SITE_URL}/group-tours/${tour.slug}`;
  const open = (tour.departures ?? []).filter((d) => d.bookable);
  if (!open.length) {
    return [{ "@type": "Offer", url, price: tour.price, priceCurrency: "INR", availability: "https://schema.org/SoldOut" }];
  }
  return open.map((d) => ({
    "@type": "Offer",
    name: `Departure ${isoDate(d.start)}`,
    url,
    price: d.price,
    priceCurrency: "INR",
    availability: AVAILABILITY[d.status] ?? "https://schema.org/InStock",
    // The offer stops being bookable when the batch starts.
    validThrough: isoDate(d.start),
    inventoryLevel: { "@type": "QuantitativeValue", value: d.seatsLeft },
  }));
}

const absolute = (src) => (!src ? null : /^https?:/.test(src) ? src : `${SITE_URL}${src.startsWith("/") ? "" : "/"}${src}`);

/**
 * Review markup from the trip's own verified reviews (a traveller can only
 * review a paid, finished booking, and staff approve it). Nothing is added
 * when there are none: no placeholder rating ever reaches a search engine.
 */
export function reviewSchema(reviews) {
  const summary = ratingSummary(reviews);
  if (!summary) return {};
  const approved = reviews.filter((r) => r.status === "approved");
  return {
    aggregateRating: { "@type": "AggregateRating", ratingValue: summary.average, reviewCount: summary.count, bestRating: 5, worstRating: 1 },
    review: approved.slice(0, 5).map((r) => ({
      "@type": "Review",
      author: { "@type": "Person", name: r.name },
      reviewRating: { "@type": "Rating", ratingValue: r.rating, bestRating: 5, worstRating: 1 },
      ...(r.text ? { reviewBody: r.text } : {}),
      ...(r.createdAt ? { datePublished: String(r.createdAt).slice(0, 10) } : {}),
    })),
  };
}

// Typed as both TouristTrip (what it is) and Product (what Google's rich
// results read: price, availability and stars in the search snippet). Every
// value is one the page itself shows.
export function tripSchema(tour, { image, reviews = [] } = {}) {
  const offers = departureOffers(tour);
  const url = `${SITE_URL}/group-tours/${tour.slug}`;
  // One image or several (cover first); every one is shown on the page.
  const imgs = (Array.isArray(image) ? image : [image]).map(absolute).filter(Boolean);
  return {
    "@context": "https://schema.org",
    "@type": ["Product", "TouristTrip"],
    "@id": `${url}#trip`,
    name: tour.title,
    description: tour.heroNote,
    url,
    ...(imgs.length ? { image: imgs } : {}),
    brand: { "@type": "Brand", name: SITE_NAME },
    ...(tour.theme ? { touristType: tour.theme, category: tour.theme } : {}),
    provider: { "@id": `${SITE_URL}/#organization` },
    itinerary: {
      "@type": "ItemList",
      numberOfItems: (tour.itinerary ?? []).length,
      itemListElement: (tour.itinerary ?? []).map((day, i) => ({
        "@type": "ListItem",
        position: i + 1,
        item: { "@type": "TouristAttraction", name: day.title, description: day.detail },
      })),
    },
    offers:
      offers.length > 1
        ? {
            "@type": "AggregateOffer",
            priceCurrency: "INR",
            lowPrice: Math.min(...offers.map((o) => o.price)),
            highPrice: Math.max(...offers.map((o) => o.price)),
            offerCount: offers.length,
            offers,
          }
        : offers[0],
    ...reviewSchema(reviews),
  };
}
