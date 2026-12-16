import { describe, expect, it } from "vitest";
import { parseAsk, placeIndex, matchTrips, mergeAsk, nextLeadStep, readLeadAnswer, leadFromAsk, describeAsk } from "./trip-chat";

const today = new Date(2026, 11, 16);
const trips = [
  { slug: "goa", title: "Goa Beach Weekend", destination: "North Goa", theme: "Beach", duration: "3N / 4D",
    departures: [{ id: "a", start: "2027-01-09", price: 12000, seatsLeft: 6 }, { id: "b", start: "2027-02-06", price: 14000, seatsLeft: 2 }] },
  { slug: "kashmir", title: "Kashmir Valley Escape", destination: "Srinagar · Gulmarg · Pahalgam", theme: "Mountains", duration: "6N / 7D",
    departures: [{ id: "c", start: "2027-01-20", price: 28000, seatsLeft: 10 }] },
];
const places = placeIndex(trips, [{ slug: "maldives-overwater", name: "Maldives Overwater" }]);

describe("parseAsk", () => {
  it("reads place, month, people and budget from one line", () => {
    const ask = parseAsk("goa in jan for 4 under 15k", { today, places });
    expect(ask).toMatchObject({ place: "Goa", placeSlugs: ["goa"], month: "2027-01", people: 4, budget: 15000 });
  });
  it("knows route stops and custom destinations", () => {
    expect(parseAsk("gulmarg snow", { today, places }).placeSlugs).toEqual(["kashmir"]);
    expect(parseAsk("maldives honeymoon", { today, places })).toMatchObject({ customSlug: "maldives-overwater", people: 2 });
  });
  it("picks up a place it doesn't list", () => {
    expect(parseAsk("trip to meghalaya", { today, places }).place).toBe("Meghalaya");
  });
  it("reads lakh, nights and weekends", () => {
    expect(parseAsk("1.5 lakh 5 nights", { today, places })).toMatchObject({ budget: 150000, days: 6 });
    expect(parseAsk("weekend in the hills", { today, places })).toMatchObject({ weekend: true, theme: "Mountains" });
  });
});

describe("matchTrips", () => {
  it("keeps a named place as a hard filter", () => {
    const r = matchTrips(trips, parseAsk("goa feb", { today, places }));
    expect(r.map((x) => x.trip.slug)).toEqual(["goa"]);
    expect(r[0].departures.map((d) => d.id)).toEqual(["b"]);
  });
  it("drops dates without enough seats or over budget", () => {
    expect(matchTrips(trips, parseAsk("goa feb for 4", { today, places }))).toEqual([]);
    expect(matchTrips(trips, parseAsk("mountains under 20k", { today, places }))).toEqual([]);
  });
  it("finds nothing for a place we don't run", () => {
    expect(matchTrips(trips, parseAsk("trip to meghalaya", { today, places }))).toEqual([]);
  });
});

describe("custom-trip lead questions", () => {
  it("skips what the chat already knows", () => {
    const lead = leadFromAsk(mergeAsk(parseAsk("kashmir", { today, places }), parseAsk("may for 4", { today, places })));
    expect(nextLeadStep(lead).key).toBe("budget");
    expect(describeAsk({ month: "2027-05" })).toMatch(/May/);
  });
  it("rejects a phone number that is too short", () => {
    expect(readLeadAnswer("phone", "98765")).toBeNull();
    expect(readLeadAnswer("phone", "98765 43210")).toBe("9876543210");
    expect(readLeadAnswer("people", "Just me")).toBe(1);
  });
});
