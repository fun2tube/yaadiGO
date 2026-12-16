import { describe, it, expect, beforeAll, beforeEach, afterAll } from "vitest";
import crypto from "node:crypto";
import { createTestDb } from "./test-db";
import { verifySignature } from "../lib/partners/techyaadi-shared";

/**
 * The link to an agent's own CRM against real Postgres: API keys that only
 * open the right agent, and signed webhook deliveries through the outbox.
 */

let ctx: Awaited<ReturnType<typeof createTestDb>>;
let t: typeof import("../lib/partners/techyaadi");

const req = (key?: string) => new Request("https://yaadigo.com/api/v1/me", { headers: key ? { authorization: `Bearer ${key}` } : {} });
const publicDns = async () => [{ address: "93.184.216.34", family: 4 }];

beforeAll(async () => {
  ctx = await createTestDb();
  process.env.DATABASE_URL = "pglite://test";
  process.env.YAADIGO_SECRETS_KEY = crypto.randomBytes(32).toString("base64");
  (globalThis as { __yaadigoDb?: unknown }).__yaadigoDb = ctx.db;
  t = await import("../lib/partners/techyaadi");
}, 60000);

beforeEach(async () => {
  await ctx.reset();
  await ctx.client.query(`
    insert into agents (id, business_name, contact_name, email, phone, status, commission_bps) values
      ('a1', 'Himalayan Trails', 'Ravi', 'ravi@example.com', '9810000001', 'approved', 1500),
      ('a2', 'Applied Co', 'Mira', 'mira@example.com', '9810000002', 'applied', 1500)`);
});

afterAll(async () => {
  await ctx.close();
});

describe("API keys", () => {
  it("opens only its own agent, and stops when removed", async () => {
    const made = await t.createApiKey("a1", "CRM");
    expect((await t.agentForRequest(req(made.key)))?.id).toBe("a1");
    expect(await t.agentForRequest(req("yg_wrong"))).toBeNull();
    expect(await t.agentForRequest(req())).toBeNull();
    const stored = await ctx.client.query<{ key_hash: string }>(`select key_hash from agent_api_keys`);
    expect(stored.rows[0].key_hash).not.toContain(made.key);
    await t.revokeApiKey("a1", made.id);
    expect(await t.agentForRequest(req(made.key))).toBeNull();
    expect(await t.listApiKeys("a1")).toHaveLength(0);
  });

  it("waits for approval and caps the count", async () => {
    await expect(t.createApiKey("a2", "CRM")).rejects.toThrow(/approved/);
    for (let i = 0; i < t.MAX_KEYS; i++) await t.createApiKey("a1", `k${i}`);
    await expect(t.createApiKey("a1", "one more")).rejects.toThrow(/Remove one/);
  });
});

describe("webhooks", () => {
  it("queues an event for the agent and delivers it signed", async () => {
    const { secret } = await t.saveWebhook("a1", { url: "https://crm.example.com/hook" });
    expect(secret).toMatch(/^whsec_/);
    const row = await t.queueAgentWebhook({ id: "e1", type: "payout.recorded", at: "2026-12-16T00:00:00Z", amount: 5000, payload: { agentId: "a1", summary: "₹5,000" } });
    expect(row).toBeTruthy();
    expect(await t.queueAgentWebhook({ id: "e2", type: "booking.updated", payload: { agentId: "a1" } })).toBeNull();
    expect(await t.queueAgentWebhook({ id: "e3", type: "payout.recorded", payload: { agentId: "a2" } })).toBeNull();

    let seen: { headers: Record<string, string>; body: string } | null = null;
    const fetchImpl = async (_url: URL, init: { headers: Record<string, string>; body: string }) => {
      seen = init;
      return new Response("ok", { status: 200 });
    };
    await t.deliverWebhook(row, { fetchImpl, resolve: publicDns });
    expect(seen!.headers["X-YaadiGo-Event"]).toBe("payout.recorded");
    expect(verifySignature(secret!, seen!.body, seen!.headers["X-YaadiGo-Signature"])).toBe(true);
    expect(JSON.parse(seen!.body).data.amount).toBe(5000);
    expect((await t.webhookFor("a1"))?.lastDeliveredAt).toBeTruthy();
  });

  it("refuses an address that resolves to a private network, and records a failed answer", async () => {
    await t.saveWebhook("a1", { url: "https://crm.example.com/hook" });
    const row = await t.queueAgentWebhook({ id: "e1", type: "lead.bought", payload: { agentId: "a1" } });
    await expect(t.deliverWebhook(row, { resolve: async () => [{ address: "10.0.0.8", family: 4 }] })).rejects.toThrow(/private/);
    await expect(
      t.deliverWebhook(row, { resolve: publicDns, fetchImpl: async () => new Response("no", { status: 500 }) }),
    ).rejects.toThrow(/500/);
    expect((await t.webhookFor("a1"))?.lastError).toMatch(/500/);
  });

  it("keeps the secret on a plain save and makes a new one on rotate", async () => {
    await t.saveWebhook("a1", { url: "https://crm.example.com/hook" });
    expect((await t.saveWebhook("a1", { url: "https://crm.example.com/v2" })).secret).toBeNull();
    expect((await t.saveWebhook("a1", { url: "https://crm.example.com/v2", rotate: true })).secret).toMatch(/^whsec_/);
    await expect(t.saveWebhook("a1", { url: "http://crm.example.com" })).rejects.toThrow(/https/);
  });
});

describe("interest", () => {
  it("records and clears the ask", async () => {
    expect((await t.setTechyaadiInterest("a1", true)).interestedAt).toBeTruthy();
    expect((await t.setTechyaadiInterest("a1", false)).interestedAt).toBeNull();
  });
});
