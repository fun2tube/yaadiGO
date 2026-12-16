import { describe, it, expect } from "vitest";
import { checkGstin, gstReadyForPayout } from "@/lib/partners/agents-shared";

describe("checkGstin", () => {
  it("accepts a real-format GSTIN typed loosely and splits out the PAN", () => {
    expect(checkGstin(" 27aapfu 0939f1zv ")).toEqual({ gstin: "27AAPFU0939F1ZV", stateCode: "27", pan: "AAPFU0939F" });
  });

  it("catches a single mistyped character with the check digit", () => {
    expect(checkGstin("27AAPFU0939F1ZW").problem).toMatch(/mistyped/);
    expect(checkGstin("27AAPFU0939F1ZV").problem).toBeUndefined();
  });

  it("says what is wrong with the shape", () => {
    expect(checkGstin("27AAPFU0939F1Z").problem).toMatch(/15 characters/);
    expect(checkGstin("27AAPF10939F1ZV").problem).toMatch(/format/);
    expect(checkGstin("45AAPFU0939F1ZV").problem).toMatch(/state code/);
  });
});

describe("gstReadyForPayout", () => {
  it("wants a GSTIN or the below-threshold answer", () => {
    expect(gstReadyForPayout({ gstStatus: "registered", gstin: "27AAPFU0939F1ZV" })).toBe(true);
    expect(gstReadyForPayout({ gstStatus: "below_threshold", gstin: null })).toBe(true);
    expect(gstReadyForPayout({ gstStatus: "unknown", gstin: null })).toBe(false);
    expect(gstReadyForPayout(null)).toBe(false);
  });
});
