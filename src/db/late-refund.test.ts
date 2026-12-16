import { describe, it, expect, beforeAll, beforeEach, afterAll } from "vitest";
import { createTestDb } from "./test-db";

/**
 * A payment that lands after its seats are gone is refunded automatically,
 * recorded as a refund, and the journal ends at zero for that booking.
 */

let ctx: Awaited<ReturnType<typeof createTestDb>>;
let c: typeof import("../lib/marketplace/checkout");
let j: typeof import("../lib/marketplace/journal");
let records: typeof import("../lib/cms/records");

beforeAll(async () => {
  ctx = await createTestDb();
  process.env.DATABASE_URL = "pglite://test";
  (globalThis as { __yaadigoDb?: unknown }).__yaadigoDb = ctx.db;
  c = await import("../lib/marketplace/checkout");
  j = await import("../lib/marketplace/journal");
  records = await import("../lib/cms/records");
}, 60000);

beforeEach(async () => {
  await ctx.reset();
  await ctx.client.query(`insert into leads (id, name, phone, source) values ('l1', 'Asha', '9876543210', 'contact')`);
  await ctx.client.query(`
    insert into bookings (id, reference, source, lead_id, status, name, trip_title, total_paise, collected_paise, trip_slug) values
      ('bk1', 'YG-1', 'checkout', 'l1', 'requested', 'Asha', 'Spiti', 1000000, 200000, 'spiti-winter')`);
  await ctx.client.query(`insert into payments (id, booking_id, kind, amount_paise, method, reference) values ('p1', 'bk1', 'advance', 200000, 'UPI', 'pay_LATE1')`);
});

afterAll(async () => {
  await ctx.close();
});

const booking = async () => (await records.getRecord("bookings", "bk1")) as Record<string, unknown> & { notes?: unknown[] };

describe("late payment with no seat", () => {
  it("refunds it, records the refund and cancels the booking", async () => {
    const calls: unknown[] = [];
    const refund = async (args: unknown) => {
      calls.push(args);
      return { refund: { id: "rfnd_TEST1", status: "processed" } };
    };
    const result = await c.refundLatePayment(await booking(), { paymentId: "pay_LATE1", amountPaise: 200000, why: "Batch full" }, { refund, source: {} });
    expect(result.ok).toBe(true);
    expect(calls).toHaveLength(1);

    const after = await booking();
    expect(after.status).toBe("cancelled");
    const b = await j.balances({ bookingId: "bk1" });
    expect(b.gateway).toBe(0);
    expect(b.traveller_held).toBe(0);

    // A re-delivered webhook does not refund twice.
    const again = await c.refundLatePayment(after, { paymentId: "pay_LATE1", amountPaise: 200000, why: "Batch full" }, { refund, source: {} });
    expect(again.already).toBe(true);
    expect(calls).toHaveLength(1);
  });

  it("leaves it to the desk when the setting is off or the refund fails", async () => {
    const off = await c.refundLatePayment(await booking(), { paymentId: "pay_LATE1", amountPaise: 200000, why: "x" }, { refund: async () => ({ refund: { id: "rfnd_X" } }), source: { MARKETPLACE_AUTO_REFUND: "0" } });
    expect(off.ok).toBeUndefined();
    expect(off.reason).toMatch(/off/);

    const failed = await c.refundLatePayment(await booking(), { paymentId: "pay_LATE1", amountPaise: 200000, why: "x" }, { refund: async () => ({ error: "gateway down" }), source: {} });
    expect(failed.reason).toMatch(/gateway down/);
    expect((await booking()).status).toBe("requested");
    expect((await j.balances({ bookingId: "bk1" })).gateway).toBe(200000);
  });
});
