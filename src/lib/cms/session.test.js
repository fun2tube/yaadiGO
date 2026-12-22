import { beforeEach, describe, expect, it, vi } from "vitest";

const jar = new Map();
let record;
vi.mock("next/headers", () => ({
  cookies: async () => ({ get: (k) => (jar.has(k) ? { value: jar.get(k) } : undefined), set: (k, v) => jar.set(k, v), delete: (k) => jar.delete(k) }),
}));
vi.mock("@/lib/cms/records", () => ({
  getRecord: vi.fn(async (c, id) => (record?.id === id ? record : null)),
  listRecords: vi.fn(async () => [record]),
  createRecord: vi.fn(), updateRecord: vi.fn(), removeRecord: vi.fn(), mutateBy: vi.fn(), upsertBy: vi.fn(),
}));
process.env.ADMIN_SESSION_SECRET = "a-secret-only-for-this-test";
const { currentUser, startSession, SESSION_COOKIE } = await import("@/lib/cms/auth");

describe("staying signed in", () => {
  beforeEach(async () => {
    vi.useRealTimers();
    jar.clear();
    record = { id: "u1", name: "Asha", status: "active", passwordHash: "one" };
    await startSession("u1");
  });

  it("lasts a month and no longer, and never hands out the password hash", async () => {
    vi.useFakeTimers({ now: Date.now() + 29 * 86_400_000 });
    expect(await currentUser()).toMatchObject({ id: "u1", name: "Asha" });
    expect(await currentUser()).not.toHaveProperty("passwordHash");
    vi.setSystemTime(Date.now() + 2 * 86_400_000);
    expect(await currentUser()).toBeNull();
  });

  it("ends when the password changes or the person is suspended", async () => {
    record = { ...record, status: "suspended" };
    expect(await currentUser()).toBeNull();
    record = { ...record, status: "active", passwordHash: "two" };
    expect(await currentUser()).toBeNull();
  });

  it("refuses an edited cookie", async () => {
    jar.set(SESSION_COOKIE, jar.get(SESSION_COOKIE).replace(/\.(\d+)\./, (_, n) => `.${Number(n) + 1}.`));
    expect(await currentUser()).toBeNull();
  });
});
