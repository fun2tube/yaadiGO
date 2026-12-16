import { describe, expect, it } from "vitest";
import { cleanCoupon, cleanPromos, couponDiscount, couponLive, yaadigoFee } from "./shared";

const now = Date.parse("2026-12-16T06:00:00Z");
const base = { code: "winter10", type: "percent", amount: "10", active: true, validFrom: "2026-12-01", validTo: "2026-12-31" };

describe("coupons", () => {
  it("cleans a coupon and refuses bad ones", () => {
    expect(cleanCoupon(base).coupon).toMatchObject({ code: "WINTER10", amount: 10, maxUses: null, trips: [] });
    expect(cleanCoupon({ ...base, code: "x" }).error).toBeTruthy();
    expect(cleanCoupon({ ...base, amount: "95" }).error).toBeTruthy();
    expect(cleanCoupon({ ...base, validTo: "2026-11-01" }).error).toBeTruthy();
  });

  it("is live only on its dates and when switched on", () => {
    const c = cleanCoupon(base).coupon;
    expect(couponLive(c, { now })).toBe(true);
    expect(couponLive({ ...c, active: false }, { now })).toBe(false);
    expect(couponLive(c, { now: Date.parse("2027-01-02T06:00:00Z") })).toBe(false);
    expect(couponLive({ ...c, trips: ["spiti"] }, { tripSlug: "kasol", now })).toBe(false);
  });

  it("never gives more than YaadiGo's own fee", () => {
    const c = cleanCoupon(base).coupon;
    const fee = yaadigoFee({ total: 40000, commissionBps: 1500 });
    expect(fee).toBe(6000);
    expect(couponDiscount(c, { tripSlug: "kasol", travellers: 2, total: 40000, fee }, undefined, now)).toEqual({ discount: 4000, capped: false });
    const big = cleanCoupon({ ...base, type: "flat", amount: "9000" }).coupon;
    expect(couponDiscount(big, { tripSlug: "kasol", travellers: 2, total: 40000, fee }, undefined, now)).toEqual({ discount: 6000, capped: true });
    expect(yaadigoFee({ total: 40000, commissionFixed: 1500 })).toBe(1500);
  });

  it("respects limits", () => {
    const c = cleanCoupon({ ...base, maxUses: "5", perPhone: "1", minTravellers: "4" }).coupon;
    const b = { tripSlug: "kasol", travellers: 4, total: 80000, fee: 12000 };
    expect(couponDiscount(c, b, { total: 5, byPhone: 0 }, now).error).toMatch(/used up/);
    expect(couponDiscount(c, b, { total: 1, byPhone: 1 }, now).error).toMatch(/already used/);
    expect(couponDiscount(c, { ...b, travellers: 2 }, { total: 0, byPhone: 0 }, now).error).toMatch(/at least 4/);
    expect(couponDiscount(c, b, { total: 0, byPhone: 0 }, now).discount).toBe(8000);
  });

  it("cleans promos", () => {
    expect(cleanPromos([{ title: "Winter drop", link: "/group-tours/kasol", on: true }]).promos[0]).toMatchObject({ title: "Winter drop", on: true });
    expect(cleanPromos([{ title: "Bad", link: "javascript:alert(1)" }]).error).toBeTruthy();
  });
});

describe("automatic deals settings", () => {
  it("won't switch a deal on without an amount", async () => {
    const { cleanDeals, DEAL_DEFAULTS } = await import("./shared");
    expect(cleanDeals({ ...DEAL_DEFAULTS, group: { ...DEAL_DEFAULTS.group, on: true } }).error).toMatch(/how much/);
    expect(cleanDeals({ ...DEAL_DEFAULTS, earlyBird: { on: true, type: "flat", amount: 500 } }).error).toMatch(/how many seats/);
    expect(cleanDeals(DEAL_DEFAULTS).deals.group).toMatchObject({ on: false, minTravellers: 4, amount: null });
  });
  it("gives early bird only while the whole booking fits in the first seats", async () => {
    const { dealCandidates } = await import("./shared");
    const deals = { earlyBird: { on: true, firstSeats: 10, type: "flat", amount: 500 } };
    expect(dealCandidates(deals, { travellers: 2, bookedOnDate: 8, total: 20000, fee: 3000 })).toHaveLength(1);
    expect(dealCandidates(deals, { travellers: 3, bookedOnDate: 8, total: 20000, fee: 3000 })).toHaveLength(0);
  });
});
