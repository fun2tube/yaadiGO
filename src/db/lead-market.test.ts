import { describe, it, expect, beforeAll, beforeEach, afterAll } from "vitest";
import { createTestDb } from "./test-db";

/**
 * Selling an enquiry to agents for credits, against real Postgres: credits
 * in, a purchase out, the buyer limit, credit back, and every credit move
 * posted to the money journal.
 */

let ctx: Awaited<ReturnType<typeof createTestDb>>;
let s: typeof import("../lib/marketplace/lead-sales");

beforeAll(async () => {
  ctx = await createTestDb();
  process.env.DATABASE_URL = "pglite://test";
  (globalThis as { __yaadigoDb?: unknown }).__yaadigoDb = ctx.db;
  s = await import("../lib/marketplace/lead-sales");
}, 60000);

beforeEach(async () => {
  await ctx.reset();
  await ctx.client.query(`insert into leads (id, name, phone, source, destination) values ('l1', 'Asha Rao', '9876543210', 'contact', 'Spiti')`);
  for (const [id, n] of [["a1", 1], ["a2", 2], ["a3", 3]]) {
    await ctx.client.query(
      `insert into agents (id, business_name, contact_name, email, phone, status, commission_bps) values ($1, $2, 'Ravi', $3, $4, 'approved', 1500)`,
      [id, `Agent ${n}`, `a${n}@example.com`, `981000000${n}`]
    );
  }
});

afterAll(async () => {
  await ctx.close();
});

const list = (maxBuyers = 2) =>
  s.listLead("l1", { priceCredits: 300, maxBuyers, destination: "Spiti", firstName: "Asha", request: "Six friends, 7 days in June, budget trip" }, { by: "Staff" });

const sum = async (where: string) =>
  Number((await ctx.client.query<{ s: string }>(`select coalesce(sum(amount_paise), 0)::text s from ledger_entries where ${where}`)).rows[0].s);

describe("lead market", () => {
  it("adds paid and bonus credits and posts them to the journal", async () => {
    await s.addCredits("a1", { paid: 1000, bonus: 100, reference: "UTR12345" }, { by: "Staff" });
    expect(await s.walletBalance("a1")).toBe(1100);
    expect(await sum("account = 'bank'")).toBe(100000);
    expect(await sum("account = 'lead_wallet'")).toBe(-110000);
    expect(await sum("account = 'platform_fee'")).toBe(10000);
    expect(await sum("true")).toBe(0);
  });

  it("refuses a top-up with no reference", async () => {
    await expect(s.addCredits("a1", { paid: 500, reference: "" }, { by: "Staff" })).rejects.toThrow(/reference/);
  });

  it("sells to the set number of buyers and spends credits", async () => {
    const listing = await list(2);
    for (const a of ["a1", "a2", "a3"]) await s.addCredits(a, { paid: 500, reference: "UTR99999" }, { by: "Staff" });
    await s.buyLead("a1", listing.id);
    await expect(s.buyLead("a1", listing.id)).rejects.toThrow(/already bought/);
    await s.buyLead("a2", listing.id);
    await expect(s.buyLead("a3", listing.id)).rejects.toThrow();
    expect(await s.walletBalance("a1")).toBe(200);
    expect(await s.walletBalance("a3")).toBe(500);
    // Lead sales are YaadiGo's income: 2 × ₹300.
    expect(await sum("account = 'platform_fee'")).toBe(-60000);
    expect(await sum("true")).toBe(0);
  });

  it("won't sell to an agent short of credits", async () => {
    const listing = await list();
    await s.addCredits("a1", { paid: 100, reference: "UTR11111" }, { by: "Staff" });
    await expect(s.buyLead("a1", listing.id)).rejects.toThrow();
    expect(await s.walletBalance("a1")).toBe(100);
  });

  it("gives credits back once for a bad lead", async () => {
    const listing = await list();
    await s.addCredits("a1", { paid: 500, reference: "UTR22222" }, { by: "Staff" });
    const purchase = await s.buyLead("a1", listing.id);
    const reason = (await import("../lib/marketplace/leads-shared")).CREDIT_REASONS[0].value;
    await s.claimCredit("a1", purchase.id, reason);
    expect(await s.walletBalance("a1")).toBe(500);
    await expect(s.claimCredit("a1", purchase.id, reason)).rejects.toThrow(/once/);
    expect(await sum("account = 'platform_fee'")).toBe(0);
    expect(await sum("true")).toBe(0);
  });

  it("adds up in the marketplace report", async () => {
    const { marketplaceReport } = await import("../lib/marketplace/reports");
    const listing = await list();
    await s.addCredits("a1", { paid: 1000, bonus: 100, reference: "UTR33333" }, { by: "Staff" });
    await s.buyLead("a1", listing.id);
    const r = await marketplaceReport({ since: new Date(Date.now() - 3_600_000), until: new Date(Date.now() + 3_600_000) });
    expect(r.creditsBought).toBe(1000);
    // One ₹300 lead sold; the ₹100 bonus is not a sale.
    expect(r.leadSales).toBe(300);
    expect(r.creditsUnspent).toBe(800);
    expect(r.seatsSold).toBe(0);
  });
});
