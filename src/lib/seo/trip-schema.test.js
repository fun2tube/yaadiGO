import { describe, it, expect } from "vitest";
import { tripSchema, departureOffers } from "./trip-schema";

const base = { slug: "spiti", title: "Spiti", heroNote: "Cold desert", theme: "Adventure", price: 18000, itinerary: [{ title: "Day 1", detail: "Drive" }] };

describe("trip schema", () => {
  it("lists only bookable departures, with seats and dates", () => {
    const tour = {
      ...base,
      departures: [
        { start: "2027-01-10", price: 18000, seatsLeft: 9, status: "available", bookable: true },
        { start: "2027-02-10", price: 19500, seatsLeft: 2, status: "filling", bookable: true },
        { start: "2026-11-01", price: 17000, seatsLeft: 0, status: "completed", bookable: false },
      ],
    };
    const schema = tripSchema(tour);
    expect(schema.offers["@type"]).toBe("AggregateOffer");
    expect(schema.offers).toMatchObject({ lowPrice: 18000, highPrice: 19500, offerCount: 2 });
    expect(schema.offers.offers[1]).toMatchObject({
      availability: "https://schema.org/LimitedAvailability",
      validThrough: "2027-02-10",
      inventoryLevel: { value: 2 },
    });
    expect(schema.url).toBe("https://yaadigo.com/group-tours/spiti");
  });

  it("marks a trip with nothing open as sold out", () => {
    const offers = departureOffers({ ...base, departures: [{ start: "2027-01-10", price: 18000, status: "soldout", bookable: false }] });
    expect(offers).toEqual([expect.objectContaining({ availability: "https://schema.org/SoldOut", price: 18000 })]);
  });

  it("uses a single Offer when one departure is open", () => {
    const schema = tripSchema({ ...base, departures: [{ start: "2027-01-10", price: 18000, seatsLeft: 9, status: "available", bookable: true }] });
    expect(schema.offers["@type"]).toBe("Offer");
  });
});

describe("trip schema rich results", () => {
  const tour = { ...base, departures: [{ start: "2027-01-10", price: 18000, seatsLeft: 9, status: "available", bookable: true }] };

  it("is a Product and TouristTrip with brand, image and the organisation as provider", () => {
    const schema = tripSchema(tour, { image: "/media/u/spiti.jpg" });
    expect(schema["@type"]).toEqual(["Product", "TouristTrip"]);
    expect(schema.image).toEqual(["https://yaadigo.com/media/u/spiti.jpg"]);
    expect(schema.brand).toEqual({ "@type": "Brand", name: "YaadiGo" });
    expect(schema.provider).toEqual({ "@id": "https://yaadigo.com/#organization" });
    expect(schema.itinerary.itemListElement[0]).toMatchObject({ position: 1, item: { name: "Day 1" } });
  });

  it("adds no rating without approved reviews", () => {
    const schema = tripSchema(tour, { reviews: [{ status: "pending", rating: 5, name: "A" }] });
    expect(schema.aggregateRating).toBeUndefined();
    expect(schema.review).toBeUndefined();
  });

  it("rates from approved reviews only", () => {
    const reviews = [
      { status: "approved", rating: 5, name: "Asha", text: "Great", createdAt: "2027-01-20T10:00:00Z" },
      { status: "approved", rating: 4, name: "Ravi" },
      { status: "rejected", rating: 1, name: "X" },
    ];
    const schema = tripSchema(tour, { reviews });
    expect(schema.aggregateRating).toMatchObject({ ratingValue: 4.5, reviewCount: 2 });
    expect(schema.review).toHaveLength(2);
    expect(schema.review[0]).toMatchObject({ author: { name: "Asha" }, reviewBody: "Great", datePublished: "2027-01-20" });
  });
});
