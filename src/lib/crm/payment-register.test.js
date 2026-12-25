import { describe, expect, it } from "vitest";
import { buildPaymentRegister, paymentPeriod, paymentCsv, refundable, requestStatus } from "@/lib/crm/payment-register";
import { customerMessage } from "@/lib/customer-whatsapp";

const at = "2026-12-23T10:00:00Z";
const now = new Date("2026-12-24T00:00:00Z").getTime();
const period = { since: new Date("2026-12-01T00:00:00Z"), until: new Date("2027-01-01T00:00:00Z") };
const payments = [
  { id: "p1", bookingId: "b1", amount: 5000, method: "UPI", reference: "pay_A", note: "Razorpay payment_link.paid · https://rzp.io/rzp/x", receivedAt: at },
  { id: "p2", bookingId: "b1", amount: -2000, method: "UPI", reference: "rfnd_B", note: "Razorpay refund of pay_A: date changed", receivedAt: at },
  { id: "p3", bookingId: "b1", amount: 300, method: "YaadiGo offer", reference: "offer_X", receivedAt: at },
  { id: "p4", bookingId: "hidden", amount: 9999, method: "Cash", receivedAt: at },
];
const bookings = [{
  id: "b1", reference: "YG26-1", name: "=Asha", phone: "+91 98765 00000", tripTitle: "Manali",
  paymentAttempts: [{ paymentId: "pay_F", amount: 5000, method: "UPI", reason: "Bank declined", at }],
  paymentLinks: [
    { id: "plink_1", url: "https://rzp.io/rzp/x", amount: 5000, sentAt: at, status: "created" },
    { id: "plink_2", url: "https://rzp.io/rzp/y", amount: 700, sentAt: at, status: "created" },
  ],
}];

describe("payment register", () => {
  const { rows, totals } = buildPaymentRegister({ payments, bookings, period, now });

  it("counts real money only, and leaves out bookings the person can't see", () => {
    expect(totals).toMatchObject({ received: 5000, refunded: 2000, net: 3000, waiting: 700, waitingCount: 1, failedCount: 1 });
    expect(rows.some((r) => r.amount === 9999)).toBe(false);
  });

  it("knows which link was paid, and which ran out", () => {
    expect(requestStatus(bookings[0].paymentLinks[0], payments, now)).toBe("paid");
    expect(requestStatus({ id: "q", status: "created", expiresAt: at }, [], now)).toBe("expired");
  });

  it("never offers back more than is left, or anything not paid online", () => {
    expect(refundable(payments[0], payments)).toBe(3000);
    expect(refundable(payments[2], payments)).toBe(0);
    expect(refundable(payments[3], payments)).toBe(0);
  });

  it("finds by phone, and keeps formulas out of the download", () => {
    expect(buildPaymentRegister({ payments, bookings, period, now, query: "9876500000" }).rows.length).toBe(rows.length);
    const csv = paymentCsv(rows);
    expect(csv).toContain("'=Asha");
    expect(csv).toContain("-2000");
  });
});

describe("the traveller's WhatsApp message", () => {
  it("says what they booked, and leaves out what we don't know", () => {
    expect(customerMessage({ kind: "booked", name: "Asha", trip: "Manali", reference: "YG26-1", travellers: 2 })).toBe(
      "Hi YaadiGo, I have booked Manali and paid online.\nBooking: YG26-1\nTravellers: 2\nName: Asha"
    );
    expect(customerMessage({ name: "Asha" })).toBe("Hi YaadiGo, I have sent you an enquiry.\nName: Asha");
  });
});

describe("the dates a search looks at", () => {
  it("looks at every payment when only a name is given, and at 30 days when nothing is", () => {
    expect(paymentPeriod({ q: "Asha" }).key).toBe("any");
    expect(paymentPeriod({ q: "Asha", period: "today" }).key).toBe("today");
    expect(paymentPeriod({}).key).toBe("30d");
    const old = [{ id: "p1", bookingId: "b1", amount: 100, method: "UPI", receivedAt: "2025-01-05T05:00:00Z" }];
    const theirs = [{ id: "b1", reference: "YG1", name: "Asha" }];
    expect(buildPaymentRegister({ payments: old, bookings: theirs, period: paymentPeriod({ q: "asha" }), query: "asha" }).rows).toHaveLength(1);
  });
});
