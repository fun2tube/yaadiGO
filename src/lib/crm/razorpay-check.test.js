import { beforeEach, describe, expect, it, vi } from "vitest";

const db = { bookings: [], payments: [], seatHolds: [] };
vi.mock("@/lib/cms/records", () => ({
  getRecord: vi.fn(async (c, id) => db[c].find((r) => r.id === id) ?? null),
  listRecords: vi.fn(async (c) => db[c]),
  updateRecord: vi.fn(async (c, id, patch) => Object.assign(db[c].find((r) => r.id === id), patch)),
}));
vi.mock("@/lib/cms/bookings", () => ({ BOOKINGS: "bookings" }));
vi.mock("@/lib/cms/seats", () => ({ SEAT_HOLDS: "seatHolds" }));
vi.mock("@/lib/crm/payments", () => ({ PAYMENTS: "payments" }));
const fetchPaymentLink = vi.fn();
vi.mock("@/lib/crm/razorpay", () => ({ fetchPaymentLink, fetchQrPayments: vi.fn(async () => ({ items: [] })) }));
vi.mock("@/lib/marketplace/checkout", () => ({ closeUnpaidCheckout: vi.fn(async () => false) }));
const handled = [];
vi.mock("@/lib/crm/razorpay-webhook", () => ({
  handleRazorpayEvent: vi.fn(async (event) => {
    const id = event.payload.payment.entity.id;
    if (handled.some((e) => e.payload.payment.entity.id === id)) return { body: { duplicate: id } };
    handled.push(event);
    return { body: { recorded: true } };
  }),
}));

const { checkBookingPayments, checkCheckout } = await import("@/lib/crm/razorpay-check");
const now = Date.now();

beforeEach(() => {
  handled.length = 0;
  fetchPaymentLink.mockReset();
  db.payments = [];
  db.bookings = [{ id: "b1", paymentLinks: [{ id: "plink_1", url: "u", status: "created", sentAt: new Date(now).toISOString(), expiresAt: new Date(now + 1e6).toISOString() }] }];
});

describe("asking Razorpay when its message never came", () => {
  it("records a paid link on the booking it was made for, once", async () => {
    fetchPaymentLink.mockResolvedValue({ id: "plink_1", notes: { bookingId: "other" }, payments: [{ payment_id: "pay_1", amount: 100, method: "upi", status: "captured" }] });
    expect(await checkBookingPayments("b1")).toMatchObject({ recorded: 1 });
    expect(handled[0].payload.payment_link.entity.notes.bookingId).toBe("b1");
    expect(db.bookings[0].paymentLinks[0].status).toBe("paid");
    expect(await checkBookingPayments("b1")).toMatchObject({ checked: 0, recorded: 0 });
  });

  it("leaves an unpaid link alone, and says when Razorpay didn't answer", async () => {
    fetchPaymentLink.mockResolvedValue({ id: "plink_1", payments: null });
    expect(await checkBookingPayments("b1")).toEqual({ checked: 1, recorded: 0, failed: 0 });
    fetchPaymentLink.mockRejectedValue(new Error("down"));
    expect(await checkBookingPayments("b1")).toEqual({ checked: 1, recorded: 0, failed: 1 });
  });

  it("does not ask again within seconds for the same checkout", async () => {
    fetchPaymentLink.mockResolvedValue({ id: "plink_2", payments: null });
    const hold = { id: "h1", bookingId: "b1", paymentLinkId: "plink_2", status: "active" };
    await checkCheckout(hold, { now });
    await checkCheckout(hold, { now: now + 5000 });
    expect(fetchPaymentLink).toHaveBeenCalledTimes(1);
  });
});
