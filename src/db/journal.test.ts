import { describe, it, expect, beforeAll, beforeEach, afterAll } from "vitest";
import { createTestDb } from "./test-db";

/**
 * The money journal against real Postgres: payments and payouts post
 * themselves, every posting balances, nothing can be edited, and a mistake is
 * fixed with a reversal.
 */

let ctx: Awaited<ReturnType<typeof createTestDb>>;
let j: typeof import("../lib/marketplace/journal");

beforeAll(async () => {
  ctx = await createTestDb();
  process.env.DATABASE_URL = "pglite://test";
  (globalThis as { __yaadigoDb?: unknown }).__yaadigoDb = ctx.db;
  j = await import("../lib/marketplace/journal");
}, 60000);

beforeEach(async () => {
  await ctx.reset();
  await ctx.client.query(`insert into leads (id, name, phone, source) values ('l1', 'Asha', '9876543210', 'contact')`);
  await ctx.client.query(`
    insert into bookings (id, reference, source, lead_id, status, name, trip_title, total_paise, trip_slug) values
      ('bk1', 'YG-1', 'quotation', 'l1', 'confirmed', 'Asha', 'Spiti', 1000000, 'spiti-winter')`);
  await ctx.client.query(`
    insert into agents (id, business_name, contact_name, email, phone, status, commission_bps) values
      ('a1', 'Himalayan Trails', 'Ravi', 'ravi@example.com', '9810000001', 'approved', 1500)`);
});

afterAll(async () => {
  await ctx.close();
});

const sumRows = async (where = "true") =>
  (await ctx.client.query<{ s: string }>(`select coalesce(sum(amount_paise), 0)::text s from ledger_entries where ${where}`)).rows[0].s;

describe("payments and payouts post themselves", () => {
  it("posts a Razorpay payment to the gateway and holds it for the traveller", async () => {
    await ctx.client.query(`insert into payments (id, booking_id, kind, amount_paise, method, reference) values ('p1', 'bk1', 'advance', 200000, 'UPI', 'pay_ABC')`);
    const b = await j.balances({ bookingId: "bk1" });
    expect(b.gateway).toBe(200000);
    expect(b.traveller_held).toBe(-200000);
    const [line] = await j.posting("payment:p1");
    expect(line.tripSlug).toBe("spiti-winter");
  });

  it("puts cash and bank payments in their own accounts, and refunds run backwards", async () => {
    await ctx.client.query(`insert into payments (id, booking_id, kind, amount_paise, method) values
      ('p1', 'bk1', 'advance', 100000, 'Cash'), ('p2', 'bk1', 'balance', 300000, 'Bank transfer'), ('p3', 'bk1', 'refund', -50000, 'Bank transfer')`);
    const b = await j.balances({ bookingId: "bk1" });
    expect(b.cash).toBe(100000);
    expect(b.bank).toBe(250000);
    expect(b.traveller_held).toBe(-350000);
  });

  it("reverses a payment row that is deleted, so the journal still matches", async () => {
    await ctx.client.query(`insert into payments (id, booking_id, kind, amount_paise, method) values ('p1', 'bk1', 'advance', 100000, 'UPI')`);
    await ctx.client.query(`delete from payments where id = 'p1'`);
    expect((await j.balances()).bank).toBe(0);
    const lines = await j.posting("payment-removed:p1");
    expect(lines[0].reversalOf).toBe("payment:p1");
  });

  it("posts a payout as held money leaving the bank", async () => {
    await ctx.client.query(`insert into agent_payouts (id, agent_id, trip_slug, departure_id, tranche, amount_paise, reference, paid_on, recorded_by_name)
      values ('po1', 'a1', 'spiti-winter', 'd1', 'after', 150000, 'UTR1234', '2026-12-01', 'Staff')`);
    const b = await j.balances({ agentId: "a1" });
    expect(b.traveller_held).toBe(150000);
    expect(b.bank).toBe(-150000);
  });
});

describe("the journal's rules", () => {
  it("refuses an edit or a delete", async () => {
    await ctx.client.query(`insert into payments (id, booking_id, kind, amount_paise, method) values ('p1', 'bk1', 'advance', 100000, 'UPI')`);
    await expect(ctx.client.query(`update ledger_entries set memo = 'x'`)).rejects.toThrow(/only be added/);
    await expect(ctx.client.query(`delete from ledger_entries`)).rejects.toThrow(/only be added/);
  });

  it("refuses a posting that does not balance, in code and in the database", async () => {
    await expect(
      j.post({ key: "fee:1", kind: "fee", lines: [{ account: "traveller_held", paise: 100 }, { account: "platform_fee", paise: -90 }] })
    ).rejects.toThrow(/does not balance/);
    await expect(
      ctx.client.query(`insert into ledger_entries (posting_key, line, kind, account, amount_paise) values ('raw', 1, 'x', 'bank', 5)`)
    ).rejects.toThrow(/does not balance/);
    expect(await sumRows()).toBe("0");
  });

  it("refuses an unknown account", async () => {
    await expect(
      j.post({ key: "x", kind: "fee", lines: [{ account: "pocket", paise: 1 }, { account: "bank", paise: -1 }] })
    ).rejects.toThrow(/Unknown account/);
  });

  it("posts a key once, however often it is sent", async () => {
    const lines = [
      { account: "traveller_held", paise: 15000, agentId: "a1" },
      { account: "platform_fee", paise: -15000, agentId: "a1" },
    ];
    expect((await j.post({ key: "fee:bk1", kind: "fee", lines })).duplicate).toBe(false);
    expect((await j.post({ key: "fee:bk1", kind: "fee", lines })).duplicate).toBe(true);
    expect((await j.balances({ agentId: "a1" })).platform_fee).toBe(-15000);
  });

  it("reverses a posting once, with a reason", async () => {
    await j.post({ key: "fee:bk1", kind: "fee", lines: [{ account: "traveller_held", paise: 15000 }, { account: "platform_fee", paise: -15000 }] });
    await expect(j.reverse("fee:bk1", { by: "Staff", reason: "" })).rejects.toThrow(/why/);
    await j.reverse("fee:bk1", { by: "Staff", reason: "Wrong booking" });
    expect((await j.reverse("fee:bk1", { by: "Staff", reason: "again" })).duplicate).toBe(true);
    await expect(j.reverse("reversal:fee:bk1", { by: "Staff", reason: "x" })).rejects.toThrow(/can't be reversed/);
    expect((await j.balances()).platform_fee).toBe(0);
    expect(await j.unbalancedPostings()).toEqual([]);
  });
});
