import { describe, it, expect, beforeAll, afterAll, vi } from "vitest";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import postgres from "postgres";

/**
 * Races for the last seat against REAL Postgres, many connections at once.
 * PGlite has one connection, so it can't show a lost update; this can.
 *
 * Runs only when TEST_DATABASE_URL points at a server where it may create a
 * scratch database (CI's postgres service, or a local one). Skipped otherwise.
 */

const ADMIN_URL = process.env.TEST_DATABASE_URL;
const NAME = `yaadigo_race_${process.pid}_${Date.now()}`;
const SLUG = "kashmir-valley-escape";

vi.mock("@/lib/cms/store", () => ({
  getOverrides: vi.fn(async () => ({ text: {}, image: {}, hidden: {}, style: {} })),
}));
vi.mock("@/lib/crm/events", () => ({ emit: vi.fn(async () => {}) }));

let admin: ReturnType<typeof postgres>;
let m: Record<string, (...args: unknown[]) => Promise<any>>;

describe.skipIf(!ADMIN_URL)("seat races on real Postgres", () => {
  beforeAll(async () => {
    admin = postgres(ADMIN_URL!, { max: 1 });
    await admin.unsafe(`create database "${NAME}"`);
    const url = new URL(ADMIN_URL!);
    url.pathname = `/${NAME}`;
    const fresh = postgres(url.toString(), { max: 1 });
    const dir = join(process.cwd(), "drizzle");
    for (const file of readdirSync(dir).filter((f) => f.endsWith(".sql")).sort()) {
      for (const statement of readFileSync(join(dir, file), "utf8").split("--> statement-breakpoint")) {
        if (statement.trim()) await fresh.unsafe(statement);
      }
    }
    await fresh.unsafe(`insert into leads (id, name, phone, source) values ('lead_1', 'Asha', '9876543210', 'contact')`);
    await fresh.end();

    process.env.DATABASE_URL = url.toString();
    m = {
      ...(await import("../lib/cms/catalogue")),
      ...(await import("../lib/cms/bookings")),
      ...(await import("../lib/cms/seats")),
    } as never;
  }, 120000);

  afterAll(async () => {
    const g = globalThis as { __yaadigoClient?: { end: () => Promise<void> } };
    await g.__yaadigoClient?.end().catch(() => {});
    if (admin) {
      await admin.unsafe(`drop database if exists "${NAME}" with (force)`).catch(() => {});
      await admin.end();
    }
  });

  const batch = async () => {
    const trip = await m.getTrip(SLUG, { includeUnpublished: true });
    return trip.departures.find((d: { bookable: boolean }) => d.bookable);
  };

  it("eight confirmations racing for the last seats: exactly one wins", async () => {
    const b = await batch();
    const left = b.seatsLeft;
    expect(left).toBeGreaterThan(0);
    const requests = [];
    for (let i = 0; i < 8; i++) {
      requests.push(await m.createBookingRequest({ tripSlug: SLUG, departureId: b.id, travellers: left, leadId: "lead_1" }));
    }
    const results = await Promise.all(requests.map((r) => m.setBookingStatus(r.id, "confirmed")));
    expect(results.filter((r) => r.ok)).toHaveLength(1);
    const after = (await m.getTrip(SLUG, { includeUnpublished: true })).departures.find((d: { id: string }) => d.id === b.id);
    expect(after.seatsLeft).toBe(0);
  }, 60000);
});
