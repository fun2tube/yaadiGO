import { beforeEach, describe, expect, it, vi } from "vitest";

const db = {};
let seq = 0;
vi.mock("@/lib/cms/records", () => {
  const all = (c) => (db[c] ??= []);
  const find = (c, k, v) => all(c).find((r) => r[k] === v) ?? null;
  return {
    listRecords: vi.fn(async (c) => [...all(c)]),
    removeRecord: vi.fn(async (c, id) => {
      db[c] = all(c).filter((r) => r.id !== id);
    }),
    upsertBy: vi.fn(async (c, k, v, patch) => {
      const row = find(c, k, v);
      if (row) return Object.assign(row, patch);
      const created = { id: `${c}_${++seq}`, [k]: v, ...patch };
      all(c).push(created);
      return created;
    }),
    mutateBy: vi.fn(async (c, k, v, mutate) => {
      const row = find(c, k, v);
      const result = await mutate(row ? { ...row } : null);
      if (!result) return null;
      if (row) return Object.assign(row, result);
      const created = { id: `${c}_${++seq}`, [k]: v, ...result };
      all(c).push(created);
      return created;
    }),
  };
});

const sent = [];
let failWith = null;
vi.mock("web-push", async () => {
  const real = await vi.importActual("web-push");
  return {
    default: {
      generateVAPIDKeys: real.default.generateVAPIDKeys,
      sendNotification: vi.fn(async (sub, payload) => {
        if (failWith) throw Object.assign(new Error("gone"), { statusCode: failWith });
        sent.push({ endpoint: sub.endpoint, payload: JSON.parse(payload) });
      }),
    },
  };
});

const SUB = {
  endpoint: "https://fcm.googleapis.com/fcm/send/abc123def456",
  keys: { p256dh: "B".repeat(87), auth: "a".repeat(22) },
};

describe("phone alerts", () => {
  beforeEach(() => {
    for (const k of Object.keys(db)) delete db[k];
    sent.length = 0;
    failWith = null;
    process.env.YAADIGO_SECRETS_KEY = "11".repeat(32);
  });

  it("makes the key pair once and keeps the private half sealed", async () => {
    const push = await import("./push");
    const first = await push.vapidKeys();
    const again = await push.vapidKeys();
    expect(again).toEqual(first);
    const row = db.siteSettings.find((r) => r.key === "vapid");
    expect(row.publicKey).toBe(first.publicKey);
    expect(JSON.stringify(row)).not.toContain(first.privateKey);
  });

  it("sends to the user's phones only, and forgets a phone that is gone", async () => {
    const push = await import("./push");
    expect(await push.saveSubscription("u1", SUB)).toBeTruthy();
    expect(await push.saveSubscription("u1", { endpoint: "http://bad" })).toBeNull();
    expect(await push.pushToUser("u2", { title: "x" })).toBe(0);
    expect(await push.pushToUser("u1", { title: "New lead", body: "Chakrata", href: "/admin/leads/l1" })).toBe(1);
    expect(sent[0].payload).toEqual({ title: "New lead", body: "Chakrata", href: "/admin/leads/l1" });

    failWith = 410;
    expect(await push.pushToUser("u1", { title: "x" })).toBe(0);
    expect(await push.subscriptionsFor("u1")).toEqual([]);
  });

  it("stays off without a secrets key", async () => {
    delete process.env.YAADIGO_SECRETS_KEY;
    const push = await import("./push");
    expect(await push.vapidKeys()).toBeNull();
  });

  it("keeps the admin and partner apps on one phone apart", async () => {
    const push = await import("./push");
    await push.saveSubscription("u1", SUB);
    await push.saveSubscription(push.agentPushId("a1"), SUB);
    expect(await push.subscriptionsFor("u1")).toHaveLength(1);
    expect(await push.subscriptionsFor("agent:a1")).toHaveLength(1);
    await push.removeSubscription("agent:a1", SUB.endpoint);
    expect(await push.subscriptionsFor("u1")).toHaveLength(1);
    expect(await push.pushToUser("u1", { title: "x" })).toBe(1);
  });
});
