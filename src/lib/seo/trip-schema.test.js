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
    expect(schema.url).toBe("https://www.yaadigo.com/group-tours/spiti");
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
