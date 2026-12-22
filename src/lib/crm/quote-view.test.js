import { describe, it, expect, vi } from "vitest";

vi.mock("@/lib/cms/users", () => ({ getUser: async () => null }));
vi.mock("@/lib/cms/records", () => ({
  listRecords: async () => [{ id: "b1", leadId: "lead-1", tripSlug: "chakrata-weekend" }],
  getRecord: async (_c, id) => (id === "lead-2" ? { id, destination: "Chakrata Weekend Escape from Delhi" } : null),
}));
vi.mock("@/lib/cms/bookings", () => ({ BOOKINGS: "bookings" }));
vi.mock("@/lib/media", () => ({ getImage: (id) => (id === "chakrata-cover" ? { id } : null) }));
vi.mock("@/lib/cms/catalogue", () => {
  const trip = {
    slug: "chakrata-weekend",
    title: "Chakrata Weekend Escape from Delhi",
    coverImageId: "chakrata-cover",
    itinerary: [
      { day: 1, title: "Delhi to Chakrata", detail: "Leave at night by tempo traveller." },
      { day: 2, title: "Tiger Falls and Chilmiri Neck", detail: "Short trek to the falls." },
      { day: 3, title: "Moila Top, back to Delhi", detail: "Morning hike, drive back." },
    ],
  };
  return { getTrip: async (slug) => (slug === trip.slug ? trip : null), getTrips: async () => [trip] };
});

const { withTripDetails, tripDays } = await import("./quote-view");

describe("quotation PDF borrows the trip's days and photo", () => {
  it("fills an empty quote from the trip booked on the same lead", async () => {
    const q = { id: "q1", leadId: "lead-1", title: "Chakrata Weekend Escape from Delhi", itinerary: null };
    const { quotation, content } = await withTripDetails(q, {});
    expect(quotation.itinerary.days.map((d) => d.title)).toEqual([
      "Delhi to Chakrata",
      "Tiger Falls and Chilmiri Neck",
      "Moila Top, back to Delhi",
    ]);
    expect(quotation.itinerary.days[1].summary).toBe("Short trek to the falls.");
    expect(content.heroImageId).toBe("chakrata-cover");
  });

  it("finds the trip by title when there is no booking", async () => {
    const q = { id: "q2", leadId: "other", title: "chakrata weekend escape from delhi" };
    const { quotation } = await withTripDetails(q, {});
    expect(quotation.itinerary.days).toHaveLength(3);
  });

  it("finds the trip from the lead's destination", async () => {
    const q = { id: "q4", leadId: "lead-2", title: "Chakrata weekend for 2" };
    const { quotation } = await withTripDetails(q, {});
    expect(quotation.itinerary.days).toHaveLength(3);
  });

  it("finds the one trip whose place leads the title", async () => {
    const q = { id: "q5", leadId: "none", title: "Custom quote", destination: "Chakrata from Delhi" };
    const { quotation } = await withTripDetails(q, {});
    expect(quotation.itinerary.days).toHaveLength(3);
  });

  it("leaves an unrelated quote alone", async () => {
    const q = { id: "q6", leadId: "none", title: "Goa beach week", destination: "Goa" };
    const { quotation, content } = await withTripDetails(q, {});
    expect(quotation.itinerary).toBeUndefined();
    expect(content.heroImageId).toBeUndefined();
  });

  it("never replaces what the salesperson set", async () => {
    const days = [{ day: 1, title: "Own plan" }];
    const q = { id: "q3", leadId: "lead-1", title: "x", itinerary: { days } };
    const { quotation, content } = await withTripDetails(q, { heroImageUrl: "https://x/y.jpg" });
    expect(quotation.itinerary.days).toBe(days);
    expect(content.heroImageId).toBeUndefined();
  });

  it("maps trip days to quote days", () => {
    expect(tripDays({ itinerary: [{ title: "A", detail: "B" }] })).toEqual([
      { day: 1, title: "A", summary: "B", imageId: null, imageUrl: null },
    ]);
  });
});
