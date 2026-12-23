import { describe, it, expect } from "vitest";

import {
  POLICY_TEMPLATES,
  balanceDueOn,
  departureFields,
  minBookingAmount,
  policyById,
  policyLines,
  refundShare,
  reviewedChanges,
} from "./offers-shared";
import { checkOffer } from "./offers-check";

const TODAY = "2026-12-15";

const offer = (patch = {}) => ({
  start: "2027-01-16",
  end: "2027-01-19",
  capacity: 18,
  yaadigoSeats: 10,
  prices: { quad: 7999, triple: 8999, double: 10499 },
  bookingAmount: 2700,
  policy: "standard",
  minToRun: 6,
  cutoffDays: 5,
  ...patch,
});

const check = (patch, ctx = {}) => checkOffer(offer(patch), { commissionBps: 1500, today: TODAY, ...ctx });

describe("booking amount", () => {
  it("covers YaadiGo's fee on the dearest price, rounded up to ₹100", () => {
    expect(minBookingAmount({ triple: 8999, double: 10499 }, 1500)).toBe(1600);
    expect(minBookingAmount({ triple: 10000 }, 2000)).toBe(2000);
  });

  it("covers a fixed fee per booking", () => {
    expect(minBookingAmount({ triple: 10000 }, { commissionBps: 1500, commissionFixed: 1250 })).toBe(1300);
  });

  it("refuses less than the minimum, and more than the cheapest price", () => {
    expect(check({ bookingAmount: 1000 }).problems).toContain("The booking amount has to be at least ₹1,600, YaadiGo's fee on these prices.");
    expect(check({ bookingAmount: 9000 }).problems).toContain("The booking amount can't be more than the lowest price.");
  });
});

describe("checkOffer", () => {
  it("accepts a sound offer and drops unpriced sharing types", () => {
    const { offer: ok } = check({ prices: { quad: null, triple: 8999, double: 10499 } });
    expect(ok.prices).toEqual({ triple: 8999, double: 10499 });
  });

  it("needs at least one price", () => {
    expect(check({ prices: { quad: null, triple: null, double: null } }).problems).toEqual(["Price at least one sharing type."]);
  });

  it("catches a dearer room with more people in it", () => {
    expect(check({ prices: { quad: 9500, triple: 8999 } }).problems).toContain(
      "Triple sharing should cost at least as much as quad sharing."
    );
  });

  it("keeps dates in order and in the future", () => {
    expect(check({ start: TODAY }).problems).toContain("The start date has to be in the future.");
    expect(check({ end: "2027-01-16" }).problems).toContain("The trip has to end after it starts.");
  });

  it("keeps YaadiGo's places and the minimum group inside the total", () => {
    const { problems } = check({ capacity: 8, yaadigoSeats: 9, minToRun: 9 });
    expect(problems).toContain("Places for YaadiGo can't be more than the total places.");
    expect(problems).toContain("The minimum group can't be bigger than the total places.");
  });

  it("never shrinks below the travellers already booked", () => {
    expect(check({ capacity: 4, yaadigoSeats: 4, minToRun: 2 }, { committed: 6 }).problems).toContain(
      "6 travellers are already booked, so the departure needs at least 6 places."
    );
  });

  it("refuses a start too close for the policy's balance date", () => {
    // Firm wants the balance 15 days ahead; a start 10 days out has no room.
    expect(check({ start: "2026-12-25", end: "2026-12-28", policy: "firm" }).problems[0]).toMatch(/too close/);
  });
});

describe("policies", () => {
  it("has three templates with the balance as the only second payment", () => {
    expect(POLICY_TEMPLATES).toHaveLength(3);
    for (const p of POLICY_TEMPLATES) expect(p.balanceDueDays).toBeGreaterThan(0);
  });

  it("returns the right share at each boundary", () => {
    const standard = policyById("standard");
    expect(refundShare(standard, 30)).toBe(0.9);
    expect(refundShare(standard, 29)).toBe(0.5);
    expect(refundShare(standard, 7)).toBe(0.25);
    expect(refundShare(standard, 6)).toBe(0);
  });

  it("reads as plain sentences", () => {
    expect(policyLines(policyById("flexible"))).toEqual([
      "Balance due 7 days before the trip starts.",
      "Cancel 15 or more days before: 90% of what you paid comes back.",
      "Cancel 7 to 14 days before: 50% of what you paid comes back.",
      "Cancel less than 7 days before: no refund.",
      "The payment company's charge on your payment is taken off the refund.",
    ]);
  });

  it("dates the balance from the start", () => {
    expect(balanceDueOn("2027-01-16", "standard")).toBe("2027-01-06");
  });
});

describe("what needs review", () => {
  const live = departureFields(check().offer);

  it("is nothing when only seats change", () => {
    expect(reviewedChanges(live, { ...live, capacity: 20, yaadigoSeats: 12 })).toEqual([]);
  });

  it("is any change to dates, prices, booking amount or policy", () => {
    expect(reviewedChanges(live, { ...live, prices: { ...live.prices, double: 10999 }, policy: "firm" })).toEqual([
      "prices",
      "policy",
    ]);
  });

  it("stores the cheapest price as the departure's from-price", () => {
    expect(live.price).toBe(7999);
  });
});
