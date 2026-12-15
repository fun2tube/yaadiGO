import { describe, expect, it } from "vitest";
import { changeRows, dateRange, priceLine, reviewChecks, travellerLine } from "@/lib/partners/review-view";

const offer = {
  start: "2027-03-10",
  end: "2027-03-14",
  capacity: 16,
  yaadigoSeats: 10,
  prices: { quad: 8999, triple: 9499 },
  bookingAmount: 2500,
  policy: "standard",
  minToRun: 6,
  cutoffDays: 7,
};

describe("review view", () => {
  it("reads dates and prices the way people say them", () => {
    expect(dateRange("2027-03-10", "2027-03-14")).toBe("10 – 14 Mar 2027 · 5 days");
    expect(priceLine(offer.prices)).toBe("Quad ₹8,999 · Triple ₹9,499");
    expect(travellerLine(offer)).toBe("From ₹8,999, book with ₹2,500, balance by 28 Feb 2027, Standard policy");
  });

  it("shows only what a new date sets, all of it to review", () => {
    const rows = changeRows({ kind: "add", proposed: offer });
    expect(rows.map((r) => r.label)).not.toContain("Double sharing");
    expect(rows.every((r) => r.now === null)).toBe(true);
    expect(rows.find((r) => r.label === "Booking amount").changed).toBe(true);
  });

  it("marks only the fields that moved on an edit", () => {
    const live = { start: offer.start, end: offer.end, capacity: 16, yaadigoSeats: 10, prices: { quad: 8999, triple: 9499 }, bookingAmount: 2500, policy: "standard", minToRun: 6, cutoffDays: 7, booked: 3, held: 1 };
    const change = { kind: "edit", proposed: { ...offer, prices: { quad: 9999, triple: 10499 }, bookingAmount: 3000 }, live, commissionBps: 1500 };
    const changed = changeRows(change).filter((r) => r.changed).map((r) => r.label);
    expect(changed).toEqual(["Quad sharing", "Triple sharing", "Booking amount"]);
    const checks = reviewChecks(change, { now: Date.parse("2027-01-01T00:00:00Z") });
    expect(checks.map((c) => c.text)).toEqual([
      "Booking amount covers YaadiGo's 15% commission",
      "Lowest price up 11%",
      "4 already booked keep their old price and policy",
    ]);
  });

  it("flags a booking amount below the minimum and a start that is close", () => {
    const checks = reviewChecks({ proposed: { ...offer, bookingAmount: 1000 }, commissionBps: 1500 }, { now: Date.parse("2027-03-01T00:00:00Z") });
    expect(checks).toEqual([
      { tone: "warn", text: "Booking amount is under the ₹2,400 minimum" },
      { tone: "warn", text: "Starts in 9 days, little time to sell" },
    ]);
  });
});
