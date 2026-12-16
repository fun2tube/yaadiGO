import { SITE_URL, SITE_NAME } from "@/lib/site";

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

export function tripSchema(tour) {
  const offers = departureOffers(tour);
  return {
    "@context": "https://schema.org",
    "@type": "TouristTrip",
    name: tour.title,
    description: tour.heroNote,
    url: `${SITE_URL}/group-tours/${tour.slug}`,
    touristType: tour.theme,
    provider: { "@type": "Organization", name: SITE_NAME, url: SITE_URL },
    itinerary: (tour.itinerary ?? []).map((day) => ({
      "@type": "TouristAttraction",
      name: day.title,
      description: day.detail,
    })),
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
  };
}
