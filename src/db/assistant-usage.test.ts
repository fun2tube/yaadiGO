import { describe, expect, it, vi, beforeAll } from "vitest";
import { createTestDb } from "./test-db";

/** The daily limit on the real storage path: counted, bounded, reset at midnight in India. */
const holder = vi.hoisted(() => ({ db: null as unknown }));
vi.mock("@/db", () => ({ getDb: () => holder.db, databaseConfigured: () => true, storageIsDurable: () => true }));

const { takeMessage, giveBack } = await import("@/lib/assistant/usage");

beforeAll(async () => {
  holder.db = (await createTestDb()).db;
});

describe("the assistant's daily limit", () => {
  const today = new Date("2026-12-22T10:00:00Z");

  it("stops at the limit, separately for each person, even when requests land together", async () => {
    const results = await Promise.all(Array.from({ length: 53 }, () => takeMessage("priya", { now: today })));
    expect(results.filter((r) => r.ok)).toHaveLength(50);
    expect((await takeMessage("arjun", { now: today })).left).toBe(49);
  });

  it("gives a message back when the AI failed", async () => {
    await giveBack("priya", { now: today });
    expect(await takeMessage("priya", { now: today })).toMatchObject({ ok: true, left: 0 });
    expect((await takeMessage("priya", { now: today })).ok).toBe(false);
  });

  it("starts again at midnight in India, not in UTC", async () => {
    expect((await takeMessage("priya", { now: new Date("2026-12-22T18:29:00Z") })).ok).toBe(false);
    expect((await takeMessage("priya", { now: new Date("2026-12-22T18:31:00Z") })).left).toBe(49);
  });
});
