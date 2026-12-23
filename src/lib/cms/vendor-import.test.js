import { describe, it, expect, beforeEach, vi } from "vitest";

/**
 * Kisse Kahani import over the real catalogue and seats code.
 * (phase 2: seats derived from bookings and holds, every change under the
 * trip's lock).
 *
 * Storage is an in-memory stand-in with the record store's rules. Its
 * `mutateBy` serialises per collection like the real file store, so two
 * confirmations racing for the last seat really do queue.
 */

const db = {};
let seq = 0;
const chains = new Map();

vi.mock("@/lib/cms/records", () => {
  const all = (c) => (db[c] ??= []);
  const find = (c, k, v) => all(c).find((r) => r[k] === v) ?? null;
  const serial = (c, task) => {
    const run = (chains.get(c) ?? Promise.resolve()).then(task, task);
    chains.set(c, run.catch(() => {}));
    return run;
  };
  return {
    listRecords: vi.fn(async (c) => [...all(c)]),
    getRecord: vi.fn(async (c, id) => find(c, "id", id)),
    createRecord: vi.fn(async (c, data) => {
      const row = { id: `${c}_${++seq}`, ...data };
      all(c).push(row);
      return row;
    }),
    updateRecord: vi.fn(async (c, id, patch) => Object.assign(find(c, "id", id) ?? {}, patch)),
    upsertBy: vi.fn(async (c, k, v, patch) => {
      const row = find(c, k, v);
      if (row) return Object.assign(row, patch);
      const created = { id: `${c}_${++seq}`, [k]: v, ...patch };
      all(c).push(created);
      return created;
    }),
    mutateBy: vi.fn((c, k, v, mutate) =>
      serial(c, async () => {
        const row = find(c, k, v);
        const result = await mutate(row ? { ...row } : null);
        if (!result) return null;
        if (row) return Object.assign(row, result);
        const created = { id: `${c}_${++seq}`, [k]: v, ...result };
        all(c).push(created);
        return created;
      })
    ),
  };
});

vi.mock("@/lib/cms/store", () => ({
  getOverrides: vi.fn(async () => ({ text: {}, image: {}, hidden: {}, style: {} })),
}));

const emitted = [];
vi.mock("@/lib/crm/events", () => ({
  emit: vi.fn(async (type, payload) => emitted.push({ type, payload })),
}));

describe("the ₹1 payment check trip", () => {
  it("opens by its link, is listed nowhere, and stops when archived", async () => {
    for (const k of Object.keys(db)) delete db[k];
    vi.resetModules();
    const { importPaymentTestTrip } = await import("./trip-import");
    const { PAYMENT_TEST_SLUG } = await import("@/lib/vendors/payment-test");
    expect(await importPaymentTestTrip()).toEqual({ created: true });
    expect(await importPaymentTestTrip()).toEqual({ created: false });
    const { getTrip, getTrips } = await import("./catalogue");
    expect(await getTrip(PAYMENT_TEST_SLUG)).toMatchObject({ price: 1, advanceAmount: 1, unlisted: true });
    expect((await getTrips()).some((t) => t.slug === PAYMENT_TEST_SLUG)).toBe(false);
    db.trips.find((t) => t.slug === PAYMENT_TEST_SLUG).status = "archived";
    vi.resetModules();
    expect(await (await import("./catalogue")).getTrip(PAYMENT_TEST_SLUG)).toBeNull();
  });
});

describe("importVendorTrips", () => {
  beforeEach(() => {
    for (const k of Object.keys(db)) delete db[k];
  });

  it("publishes the six trips once, with Friday batches, and only tops up on later runs", async () => {
    vi.resetModules();
    const { importVendorTrips } = await import("./trip-import");
    const first = await importVendorTrips({ today: "2026-12-18" });
    expect(first.failed).toEqual([]);
    expect(first.created).toHaveLength(7);
    expect(db.trips.find((t) => t.slug === "kedarkantha-trek")).toMatchObject({ status: "draft", live: null });

    const { getTrip } = await import("./catalogue");
    expect(await getTrip("kedarkantha-trek")).toBeNull();
    const trip = await getTrip("chakrata-from-delhi");
    expect(trip).toMatchObject({ title: "Chakrata from Delhi", published: true, advanceAmount: 900 });
    expect(trip.departures[0]).toMatchObject({ start: "2026-12-25", price: 4999, capacity: 20 });
    expect(db.departures.some((d) => d.id === "chakrata-from-delhi-2026-12-25")).toBe(true);

    const again = await importVendorTrips({ today: "2026-12-18" });
    expect(again).toEqual({ created: [], topped: [], reworded: [], failed: [] });

    const week = await importVendorTrips({ today: "2026-12-25" });
    expect(week.topped).toHaveLength(7);
    expect(week.topped[0].added).toBe(1);
  });
});

describe("importCustomisedVendorTrips", () => {
  beforeEach(() => {
    for (const k of Object.keys(db)) delete db[k];
  });

  it("fills in Kedarkantha's ₹1,500 advance once on a trip saved without one", async () => {
    vi.resetModules();
    const { importVendorTrips } = await import("./trip-import");
    await importVendorTrips({ today: "2026-12-18" });
    const row = db.trips.find((t) => t.slug === "kedarkantha-trek");
    expect(row.draft.advanceAmount).toBe(1500);
    Object.assign(row, { status: "published", live: { ...row.draft, advanceAmount: 0, title: "Edited" }, draft: null });
    await importVendorTrips({ today: "2026-12-18" });
    expect(row.live).toMatchObject({ advanceAmount: 1500, title: "Edited" });
  });

  it("adds Holidays Planners' trips once and leaves an edited one alone", async () => {
    vi.resetModules();
    const { importCustomisedVendorTrips } = await import("./trip-import");
    const first = await importCustomisedVendorTrips();
    expect(first.failed).toEqual([]);
    expect(first.created).toBeGreaterThan(70);

    const { getDestinations } = await import("./catalogue");
    const live = (await getDestinations()).filter((p) => p.managed !== false && p.slug === "kashmir-honeymoon-delight");
    expect(live[0]).toMatchObject({ destination: "Kashmir", tripType: "customised" });

    db.trips.find((t) => t.slug === "kashmir-honeymoon-delight").status = "archived";
    expect(await importCustomisedVendorTrips()).toEqual({ created: 0, failed: [] });
  });
});
