import { describe, expect, it } from "vitest";
import { customerPaid, customerRefund, daysBefore, refundOwed } from "./cancel-shared";

const pay = (amount, method = "UPI") => ({ amount, method });
const at = (today, payments = [pay(1800)], over = {}) => customerRefund({ total: 9998, payments, policyId: "standard", start: "2027-02-20", today, ...over });

describe("what goes back when the customer cancels", () => {
  it("is the policy's share of the trip price, never more than they paid", () => {
    const full = [pay(9998)];
    expect(at("2027-01-21", full)).toMatchObject({ days: 30, share: 0.9, refund: 8999 });
    expect(at("2027-01-22", full)).toMatchObject({ days: 29, share: 0.5, refund: 4999 });
    expect(at("2027-02-13", full)).toMatchObject({ days: 7, share: 0.25, refund: 2500 });
    expect(at("2027-02-14", full)).toMatchObject({ days: 6, share: 0, refund: 0 });
    // Only the booking amount paid: capped at that.
    expect(at("2027-02-13")).toMatchObject({ paid: 1800, refund: 1800 });
    expect(at("2027-02-14")).toMatchObject({ refund: 0 });
  });

  it("does not count YaadiGo's own discount, or money already sent back", () => {
    expect(customerPaid([pay(1500), pay(300, "YaadiGo offer")])).toBe(1500);
    expect(customerPaid([pay(1800), pay(-1800)])).toBe(0);
  });

  it("leaves a trip without a policy to the desk", () => {
    expect(at("2027-01-01", [pay(500)], { policyId: null }).refund).toBe(null);
    expect(at("2027-01-01", [pay(500)], { start: null }).refund).toBe(null);
    expect(daysBefore("2027-01-02", "2027-01-01")).toBe(1);
  });
});

describe("what is still to send", () => {
  const booking = { status: "cancelled", cancellation: { keep: 800 } };
  it("falls as refunds go out, and rises if money lands late", () => {
    expect(refundOwed(booking, [pay(1800)])).toBe(1000);
    expect(refundOwed(booking, [pay(1800), pay(-400)])).toBe(600);
    expect(refundOwed(booking, [pay(1800), pay(-1000)])).toBe(0);
    expect(refundOwed(booking, [pay(1800), pay(-1000), pay(50)])).toBe(50);
  });
  it("is nothing on a live booking or an old cancellation", () => {
    expect(refundOwed({ status: "paid", cancellation: null }, [pay(10)])).toBe(0);
    expect(refundOwed({ status: "cancelled" }, [pay(10)])).toBe(0);
  });
});
