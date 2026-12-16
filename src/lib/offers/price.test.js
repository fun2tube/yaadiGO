import { describe, expect, it, vi } from "vitest";

const holds = [];
const coupons = [];
const settingsRows = [];
vi.mock("@/lib/cms/records", () => ({
  listRecords: async (name) => (name === "coupons" ? coupons : name === "seatHolds" ? holds : name === "siteSettings" ? settingsRows : []),
  removeRecord: async () => {},
  upsertBy: async () => {},
}));
vi.mock("@/lib/cms/seats", () => ({ SEAT_HOLDS: "seatHolds" }));
vi.mock("@/lib/cms/site-settings", () => ({ SITE_SETTINGS: "siteSettings" }));
const tour = {
  slug: "kasol",
  advanceAmount: 2000,
  pickups: [{ id: "delhi", delta: 0 }],
  departures: [{ id: "d1", price: 10000, bookingAmount: 2000, agentId: "a1" }],
};
vi.mock("@/lib/cms/catalogue", () => ({ getTrip: async (slug) => (slug === "kasol" ? tour : null) }));
vi.mock("@/lib/partners/agents", () => ({
  assignmentsForTrip: async () => [{ agentId: "a1", commissionBps: 1500, endedAt: null }],
}));
vi.mock("@/lib/tours", () => ({
  quoteBooking: ({ departure, travellers }) => ({ total: departure.price * travellers, advance: departure.bookingAmount * travellers }),
}));

const { priceWithCoupon, usesOf } = await import("./index");
const base = { tripSlug: "kasol", departureId: "d1", travellers: 2 };

describe("priceWithCoupon", () => {
  it("gives the discount, capped at YaadiGo's fee on the booking", async () => {
    coupons.splice(0, coupons.length, { code: "BIG", type: "percent", amount: 50, active: true, trips: [] });
    // 50% of 20,000 would be 10,000, but YaadiGo's fee is 15% = 3,000.
    expect(await priceWithCoupon({ ...base, code: "BIG" })).toMatchObject({ code: "BIG", discount: 3000, capped: true });
  });

  it("refuses a code that is off, unknown, or for another trip", async () => {
    coupons.splice(0, coupons.length, { code: "OFF", type: "flat", amount: 500, active: false, trips: [] }, { code: "GOA", type: "flat", amount: 500, active: true, trips: ["goa"] });
    expect((await priceWithCoupon({ ...base, code: "OFF" })).error).toBeTruthy();
    expect((await priceWithCoupon({ ...base, code: "GOA" })).error).toBeTruthy();
    expect((await priceWithCoupon({ ...base, code: "NOPE" })).error).toBe("That code isn't valid.");
  });

  it("counts open and paid checkouts as uses, and stops at the limit", async () => {
    coupons.splice(0, coupons.length, { code: "ONE", type: "flat", amount: 500, active: true, trips: [], maxUses: 1 });
    holds.splice(0, holds.length, { kind: "checkout", couponCode: "ONE", status: "active", expiresAt: new Date(Date.now() + 60000).toISOString(), phone: "9876543210" });
    expect((await usesOf("ONE", "9876543210")).total).toBe(1);
    expect((await priceWithCoupon({ ...base, code: "ONE" })).error).toBeTruthy();
    holds[0].status = "expired";
    expect(await priceWithCoupon({ ...base, code: "ONE" })).toMatchObject({ discount: 500 });
  });
});

describe("automatic deals", () => {
  const setDeals = (deals) => {
    settingsRows.splice(0, settingsRows.length, { key: "deals", deals });
  };

  it("applies the group deal with no code, and picks the bigger of code and deal", async () => {
    holds.splice(0);
    setDeals({ group: { on: true, minTravellers: 2, type: "flat", amount: 1000 } });
    expect(await priceWithCoupon({ ...base })).toMatchObject({ code: "GROUP", discount: 1000, auto: true });
    coupons.splice(0, coupons.length, { code: "SMALL", type: "flat", amount: 300, active: true, trips: [] });
    expect(await priceWithCoupon({ ...base, code: "SMALL" })).toMatchObject({ code: "GROUP", auto: true });
    expect(await priceWithCoupon({ ...base, code: "GROUP" })).toMatchObject({ code: "GROUP" });
    expect(await priceWithCoupon({ ...base, travellers: 1 })).toEqual({});
  });

  it("refuses someone's own invite code, and invites only while switched on", async () => {
    setDeals({ referral: { on: true, type: "flat", amount: 500 } });
    coupons.splice(0, coupons.length, { code: "REF-ABCDEF", kind: "referral", active: true, trips: [], perPhone: 1, referrerPhone: "9876543210" });
    expect((await priceWithCoupon({ ...base, code: "REF-ABCDEF", phone: "98765 43210" })).error).toMatch(/own invite/);
    expect(await priceWithCoupon({ ...base, code: "REF-ABCDEF", phone: "9000000000" })).toMatchObject({ discount: 500 });
    setDeals({ referral: { on: false, type: "flat", amount: 500 } });
    expect((await priceWithCoupon({ ...base, code: "REF-ABCDEF" })).error).toMatch(/aren't running/);
    settingsRows.splice(0);
  });
});
