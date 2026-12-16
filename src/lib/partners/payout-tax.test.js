import { describe, it, expect } from "vitest";
import { commissionInvoiceLines, payoutBreakdown, share, taxRatesFrom } from "@/lib/partners/payout-tax";

describe("share", () => {
  it("rounds half a paisa up", () => {
    expect(share(1_000_000, 1800)).toBe(180_000);
    expect(share(333, 1500)).toBe(50); // 49.95 → 50
    expect(share(3, 1500)).toBe(0); // 0.45 → 0
  });
});

describe("taxRatesFrom", () => {
  it("leaves unset rates empty rather than zero", () => {
    expect(taxRatesFrom({})).toEqual({ commissionGstBps: null, gstTcsBps: null });
    expect(taxRatesFrom({ YAADIGO_COMMISSION_GST_BPS: "1800", YAADIGO_GST_TCS_BPS: " " })).toEqual({
      commissionGstBps: 1800,
      gstTcsBps: null,
    });
  });

  it("refuses a rate that is not whole basis points", () => {
    expect(() => taxRatesFrom({ YAADIGO_COMMISSION_GST_BPS: "18%" })).toThrow(/basis points/);
    expect(() => taxRatesFrom({ YAADIGO_GST_TCS_BPS: "0.5" })).toThrow(/basis points/);
  });
});

describe("payoutBreakdown", () => {
  const base = { tripValuePaise: 2_000_000, commissionBps: 1800 }; // ₹20,000 at 18%

  it("takes commission and the GST on it, and nothing else when TCS is not set", () => {
    const result = payoutBreakdown({ ...base, rates: { commissionGstBps: 1800, gstTcsBps: null }, gstStatus: "registered" });
    expect(result.lines.map((l) => [l.kind, l.paise])).toEqual([
      ["trip_value", 2_000_000],
      ["commission", -360_000],
      ["commission_gst", -64_800],
    ]);
    expect(result.payoutPaise).toBe(1_575_200);
    expect(result.missing).toEqual([]);
  });

  it("adds a TCS line only for a registered agent and only once a rate is set", () => {
    const rates = { commissionGstBps: 1800, gstTcsBps: 50 };
    const registered = payoutBreakdown({ ...base, rates, gstStatus: "registered" });
    expect(registered.lines.at(-1)).toMatchObject({ kind: "gst_tcs", paise: -10_000, rateBps: 50 });
    expect(registered.payoutPaise).toBe(1_565_200);

    const small = payoutBreakdown({ ...base, rates, gstStatus: "below_threshold" });
    expect(small.lines.some((l) => l.kind === "gst_tcs")).toBe(false);
  });

  it("names what has to be settled before paying", () => {
    const result = payoutBreakdown({ ...base, rates: {}, gstStatus: "unknown" });
    expect(result.missing).toEqual(["agentGst", "commissionGstRate"]);
  });

  it("gives the commission invoice as positive lines", () => {
    const result = payoutBreakdown({ ...base, rates: { commissionGstBps: 1800 }, gstStatus: "registered" });
    expect(commissionInvoiceLines(result).map((l) => [l.kind, l.paise])).toEqual([
      ["commission", 360_000],
      ["commission_gst", 64_800],
    ]);
  });
});
