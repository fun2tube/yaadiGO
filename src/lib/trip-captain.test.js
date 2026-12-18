import { describe, expect, it } from "vitest";
import { captainFor, initialsOf, safePhotoUrl } from "./trip-captain";
import { mergeDepartureEdits } from "./cms/departure-edits";
import { checkOffer } from "./partners/offers-check";
import { departureFields, offerFromDeparture, INSTANT_FIELDS } from "./partners/offers-shared";
import { TripContentSchema, emptyContent, tourFromContent } from "./trip-model";

describe("captainFor", () => {
  const tour = { captain: { name: "Riya Sharma", about: "Led 40 treks", photoUrl: "/uploads/riya.jpg" } };
  it("uses the date's own captain first, then the trip's", () => {
    expect(captainFor(tour, { captainName: "Aman" })).toEqual({ name: "Aman", about: "", photoUrl: null });
    expect(captainFor(tour, {})).toEqual({ name: "Riya Sharma", about: "Led 40 treks", photoUrl: "/uploads/riya.jpg" });
    expect(captainFor({}, {})).toBeNull();
    expect(captainFor({ captain: { name: "  " } }, null)).toBeNull();
  });
  it("never passes an unsafe photo address", () => {
    expect(safePhotoUrl("javascript:alert(1)")).toBeNull();
    expect(safePhotoUrl("http://x.com/a.jpg")).toBeNull();
    expect(safePhotoUrl("//evil.com/a.jpg")).toBeNull();
    expect(safePhotoUrl("https://be.yaadigo.com/uploads/a.jpg")).toBe("https://be.yaadigo.com/uploads/a.jpg");
  });
  it("initials for the icon", () => {
    expect(initialsOf("Riya Kumari Sharma")).toBe("RS");
    expect(initialsOf("aman")).toBe("A");
    expect(initialsOf("")).toBe("?");
  });
});

describe("captain flows through the trip and its dates", () => {
  it("trip content keeps the captain and rejects a bad photo", () => {
    const content = TripContentSchema.parse({ ...emptyContent("group"), captain: { name: "Riya", about: "", photoUrl: "/a.jpg" } });
    expect(tourFromContent("x", content).captain.name).toBe("Riya");
    expect(TripContentSchema.safeParse({ ...emptyContent("group"), captain: { name: "R", photoUrl: "javascript:x" } }).success).toBe(false);
  });
  it("an admin save keeps a date's captain", () => {
    const live = [{ id: "a", start: "2027-01-01", end: "2027-01-05", price: 9000, capacity: 12, captainName: "Aman" }];
    const kept = mergeDepartureEdits(live, [{ id: "a", start: "2027-01-01", end: "2027-01-05", price: 9000, capacity: 12 }]);
    expect(kept.departures[0].captainName).toBe("Aman");
    const changed = mergeDepartureEdits(live, [{ ...live[0], captainName: "Neha" }]);
    expect(changed.departures[0].captainName).toBe("Neha");
  });
  it("an agent's captain goes live at once, not through review", () => {
    expect(INSTANT_FIELDS).toContain("captainName");
    const offer = { start: "2099-01-01", end: "2099-01-05", capacity: 16, yaadigoSeats: 10, prices: { triple: 10000 }, bookingAmount: 2000, policy: "standard", captainName: "Aman" };
    const checked = checkOffer(offer, { commissionBps: 1500, today: "2098-12-01" });
    expect(checked.offer.captainName).toBe("Aman");
    expect(departureFields(checked.offer).captainName).toBe("Aman");
    expect(offerFromDeparture({ ...departureFields(checked.offer) }).captainName).toBe("Aman");
  });
});
