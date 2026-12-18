import { describe, it, expect, beforeEach, vi } from "vitest";

/**
 * Every Razorpay event we act on, delivered twice, because Razorpay re-delivers
 * by design. The ledger must end up with one row per gateway id and the
 * booking must never lose its status to a failed or expired attempt.
 */

const db = { bookings: [], payments: [] };
let seq = 0;

vi.mock("@/lib/cms/records", () => ({
  createRecord: vi.fn(async (collection, data) => {
    const row = { id: `${collection}_${++seq}`, ...data };
    (db[collection] ??= []).push(row);
    return row;
  }),
  updateRecord: vi.fn(async (collection, id, patch) => {
    const row = (db[collection] ?? []).find((r) => r.id === id);
    if (!row) return null;
    Object.assign(row, patch);
    return row;
  }),
  listRecords: vi.fn(async (collection) => db[collection] ?? []),
  getRecord: vi.fn(async (collection, id) => (db[collection] ?? []).find((r) => r.id === id) ?? null),
  upsertBy: vi.fn(async () => null),
}));
vi.mock("@/lib/crm/events", () => ({ emit: vi.fn(async () => {}), timelineFor: vi.fn(async () => []) }));
const settleCheckout = vi.fn(async () => ({ ok: true }));
vi.mock("@/lib/marketplace/checkout", () => ({ settleCheckout: (...a) => settleCheckout(...a) }));

const { handleRazorpayEvent } = await import("@/lib/crm/razorpay-webhook");

const booking = (extra = {}) => ({
  id: "b1",
  reference: "YG-1",
  name: "Asha",
  status: "confirmed",
  total: 10000,
  collected: 0,
  ...extra,
});

const twice = async (event) => [await handleRazorpayEvent(event), await handleRazorpayEvent(event)];

beforeEach(() => {
  db.bookings = [booking()];
  db.payments = [];
  settleCheckout.mockClear();
});

describe("money in", () => {
  it("records a link payment once", async () => {
    const event = {
      event: "payment_link.paid",
      payload: {
        payment: { entity: { id: "pay_A1", amount: 200000, method: "upi", notes: { bookingId: "b1", kind: "advance" } } },
        payment_link: { entity: { id: "plink_1", short_url: "https://rzp.io/x", notes: { bookingId: "b1" } } },
      },
    };
    const [first, second] = await twice(event);
    expect(first.body.recorded).toBe(true);
    expect(second.body.duplicate).toBe("pay_A1");
    expect(db.payments).toHaveLength(1);
    expect(db.bookings[0].collected).toBe(2000);
  });

  it("records a QR payment from the QR's notes", async () => {
    const event = {
      event: "qr_code.credited",
      payload: {
        payment: { entity: { id: "pay_Q1", amount: 150000, method: "upi", notes: [] } },
        qr_code: { entity: { id: "qr_1", notes: { bookingId: "b1", kind: "advance" } } },
      },
    };
    const [first, second] = await twice(event);
    expect(first.body.recorded).toBe(true);
    expect(second.body.duplicate).toBe("pay_Q1");
    expect(db.payments).toHaveLength(1);
    expect(db.payments[0].note).toContain("QR qr_1");
    expect(db.bookings[0].collected).toBe(1500);
  });

  it("ignores a QR payment with no booking (a static shop QR)", async () => {
    const res = await handleRazorpayEvent({
      event: "qr_code.credited",
      payload: { payment: { entity: { id: "pay_Q2", amount: 100, method: "upi" } }, qr_code: { entity: { id: "qr_2", notes: {} } } },
    });
    expect(res.status).toBe(200);
    expect(res.body.ignored).toBe("no bookingId");
    expect(db.payments).toHaveLength(0);
  });
});

describe("refund.processed", () => {
  it("records the refund against the refunded payment's booking, once", async () => {
    db.payments = [{ id: "p1", bookingId: "b1", reference: "pay_A1", amount: 2000, method: "UPI", kind: "advance" }];
    db.bookings[0].collected = 2000;
    db.bookings[0].status = "part-paid";
    const event = {
      event: "refund.processed",
      payload: {
        refund: { entity: { id: "rfnd_1", payment_id: "pay_A1", amount: 50000, notes: [] } },
        payment: { entity: { id: "pay_A1", method: "upi", notes: [] } },
      },
    };
    const [first, second] = await twice(event);
    expect(first.body.recorded).toBe(true);
    expect(second.body.duplicate).toBe("rfnd_1");
    const refunds = db.payments.filter((p) => p.kind === "refund");
    expect(refunds).toHaveLength(1);
    expect(refunds[0].amount).toBe(-500);
    expect(db.bookings[0].collected).toBe(1500);
  });

  it("ignores a refund it cannot match to a booking", async () => {
    const res = await handleRazorpayEvent({
      event: "refund.processed",
      payload: { refund: { entity: { id: "rfnd_2", payment_id: "pay_unknown", amount: 100 } } },
    });
    expect(res.body.ignored).toBe("no bookingId");
    expect(db.payments).toHaveLength(0);
  });
});

describe("payment.failed", () => {
  it("notes the attempt once and keeps the booking's status", async () => {
    const event = {
      event: "payment.failed",
      payload: {
        payment: {
          entity: { id: "pay_F1", amount: 200000, method: "upi", error_description: "Payment was declined by the bank", notes: { bookingId: "b1" } },
        },
      },
    };
    const [first, second] = await twice(event);
    expect(first.body.noted).toBe("pay_F1");
    expect(second.body.duplicate).toBe("pay_F1");
    expect(db.bookings[0].paymentAttempts).toHaveLength(1);
    expect(db.bookings[0].paymentAttempts[0].reason).toContain("declined");
    expect(db.bookings[0].status).toBe("confirmed");
    expect(db.payments).toHaveLength(0);
  });
});

describe("expired links and closed QRs", () => {
  it("marks an expired link once so the desk can resend", async () => {
    db.bookings[0].paymentLinks = [{ id: "plink_1", status: "created" }];
    const event = { event: "payment_link.expired", payload: { payment_link: { entity: { id: "plink_1", notes: { bookingId: "b1" } } } } };
    const [first, second] = await twice(event);
    expect(first.body.marked).toBe("expired");
    expect(second.body.duplicate).toBe("plink_1");
    expect(db.bookings[0].paymentLinks[0].status).toBe("expired");
    expect(db.bookings[0].status).toBe("confirmed");
  });

  it("marks a QR closed, or paid when it closed because it was paid", async () => {
    db.bookings[0].paymentQrs = [
      { id: "qr_1", status: "active" },
      { id: "qr_2", status: "active" },
    ];
    await handleRazorpayEvent({ event: "qr_code.closed", payload: { qr_code: { entity: { id: "qr_1", close_reason: "on_demand", notes: { bookingId: "b1" } } } } });
    await handleRazorpayEvent({ event: "qr_code.closed", payload: { qr_code: { entity: { id: "qr_2", close_reason: "paid", notes: { bookingId: "b1" } } } } });
    const again = await handleRazorpayEvent({ event: "qr_code.closed", payload: { qr_code: { entity: { id: "qr_1", close_reason: "on_demand", notes: { bookingId: "b1" } } } } });
    expect(db.bookings[0].paymentQrs.map((q) => q.status)).toEqual(["closed", "paid"]);
    expect(again.body.duplicate).toBe("qr_1");
  });
});

it("ignores events it does not handle with a 200", async () => {
  const res = await handleRazorpayEvent({ event: "order.paid" });
  expect(res).toEqual({ status: 200, body: { ok: true, ignored: "order.paid" } });
});
