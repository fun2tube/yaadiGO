import { describe, it, expect } from "vitest";
import * as schema from "./schema";

/**
 * Fields the code saves must have a column. The repository drops one that has
 * none and only logs it, so a checkout showed a coupon's discount, lost it on
 * save and charged full price; nothing failed (full test, 2026-12-23). The
 * tests that covered it use an in-memory store, which keeps every field.
 */
describe("fields that were once lost on save", () => {
  it("a checkout keeps the offer it was priced with", () => {
    expect(Object.keys(schema.seatHolds)).toEqual(expect.arrayContaining(["couponCode", "discountPaise", "offerRecordedAt"]));
  });
  it("a booking keeps the payment links and QRs sent for it, and failed payments", () => {
    expect(Object.keys(schema.bookings)).toEqual(expect.arrayContaining(["cancellation", "customerId", "paymentLinks", "paymentQrs", "paymentAttempts"]));
  });
  it("a lead keeps its calls and the trip it came from", () => {
    expect(Object.keys(schema.leads)).toEqual(expect.arrayContaining(["calls", "followUpToldFor", "packageSlug"]));
  });
});
