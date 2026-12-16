import { describe, expect, it } from "vitest";
import { byVibe, fewestSeats, fromPrice, inMonth, monthLabel, openDepartures, openMonths, tripDays, vibesFor } from "@/lib/site/trip-picks";

const goa = {
  slug: "goa",
  theme: "Beach",
  region: "India",
  price: 13900,
  departures: [
    { id: "a", start: "2027-01-24", end: "2027-01-27", price: 13900, seatsLeft: 9, bookable: true },
    { id: "b", start: "2026-12-28", end: "2026-12-31", price: 21500, seatsLeft: 3, bookable: true },
    { id: "c", start: "2026-11-14", end: "2026-11-17", price: 9000, seatsLeft: 0, bookable: false },
  ],
};
const bali = {
  slug: "bali",
  theme: "Relaxation",
  region: "International",
  price: 64000,
  departures: [{ id: "d", start: "2027-02-10", end: "2027-02-17", price: 64000, seatsLeft: 12, bookable: true }],
};

describe("trip picks", () => {
  it("uses only dates someone can book, soonest first", () => {
    expect(openDepartures(goa).map((d) => d.id)).toEqual(["b", "a"]);
    expect(fromPrice(goa)).toBe(13900);
    expect(fewestSeats(goa)).toBe(3);
  });

  it("counts trip days from the dates, both ends included", () => {
    expect(tripDays(goa)).toBe(4);
    expect(tripDays(bali)).toBe(8);
  });

  it("files trips under each vibe and hides vibes that find nothing", () => {
    expect(byVibe([goa, bali], "weekend").map((t) => t.slug)).toEqual(["goa"]);
    expect(byVibe([goa, bali], "abroad").map((t) => t.slug)).toEqual(["bali"]);
    expect(byVibe([goa, bali], "filling").map((t) => t.slug)).toEqual(["goa"]);
    expect(byVibe([goa, bali], "unknown")).toHaveLength(2);
    const keys = vibesFor([goa, bali]).map((v) => v.key);
    expect(keys).toContain("budget");
    expect(keys).not.toContain("mountains");
  });

  it("lists months with an open date and labels other years", () => {
    expect(openMonths([goa, bali])).toEqual(["2026-12", "2027-01", "2027-02"]);
    expect(inMonth(goa, "2026-11")).toBe(false);
    expect(inMonth(goa, "2027-01")).toBe(true);
    expect(monthLabel("2027-01", new Date("2026-12-16T00:00:00Z"))).toBe("Jan ’27");
    expect(monthLabel("2026-12", new Date("2026-12-16T00:00:00Z"))).toBe("Dec");
  });
});
