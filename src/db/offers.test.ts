import { describe, it, expect, beforeAll, beforeEach, afterAll, vi } from "vitest";
import { createTestDb } from "./test-db";

/**
 * Departures a partner sells, against real Postgres and the real trip lock:
 * a new date waits for review, approval puts it on the trip with its sharing
 * prices, seat changes go live at once, price changes go back to review, and
 * offline sales block places without ever overselling.
 */

// The trip's departures live in the record store, whose trip lock holds a
// transaction open while it reads bookings; PGlite has one connection, so
// that read would wait on itself. The store gets the same in-memory stand-in
// the seat tests use, serialised per collection like the real one. Agents,
// assignments and the review queue stay on real Postgres.
const store: Record<string, Record<string, unknown>[]> = {};
let seq = 0;
const chains = new Map<string, Promise<unknown>>();

vi.mock("@/lib/cms/records", () => {
  const all = (c: string) => (store[c] ??= []);
  const find = (c: string, k: string, v: unknown) => all(c).find((r) => r[k] === v) ?? null;
  const serial = (c: string, task: () => Promise<unknown>) => {
    const run = (chains.get(c) ?? Promise.resolve()).then(task, task);
    chains.set(c, run.catch(() => {}));
    return run;
  };
  return {
    listRecords: vi.fn(async (c: string) => [...all(c)]),
    getRecord: vi.fn(async (c: string, id: string) => find(c, "id", id)),
    createRecord: vi.fn(async (c: string, data: Record<string, unknown>) => {
      const row = { id: `${c}_${++seq}`, ...data };
      all(c).push(row);
      return row;
    }),
    updateRecord: vi.fn(async (c: string, id: string, patch: object) => Object.assign(find(c, "id", id) ?? {}, patch)),
    upsertBy: vi.fn(async (c: string, k: string, v: unknown, patch: object) => {
      const row = find(c, k, v);
      if (row) return Object.assign(row, patch);
      const created = { id: `${c}_${++seq}`, [k]: v, ...patch };
      all(c).push(created);
      return created;
    }),
    mutateBy: vi.fn((c: string, k: string, v: unknown, mutate: (row: object | null) => Promise<object | null>) =>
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

// The catalogue caches per request; a test is many requests in a row.
vi.mock("react", async (original) => ({ ...(await original<typeof import("react")>()), cache: <T,>(fn: T) => fn }));

vi.mock("@/lib/crm/events", () => ({ emit: vi.fn(async () => {}) }));

vi.mock("@/lib/cms/store", () => ({
  getOverrides: vi.fn(async () => ({ text: {}, image: {}, hidden: {}, style: {} })),
}));

let ctx: Awaited<ReturnType<typeof createTestDb>>;
let o: typeof import("../lib/partners/offers");
let tours: typeof import("../lib/tours");
let catalogue: typeof import("../lib/cms/catalogue");

const SLUG = "chopta-tungnath";
const START = "2027-01-16";

const offer = (patch: Record<string, unknown> = {}) => ({
  start: START,
  end: "2027-01-19",
  capacity: 18,
  yaadigoSeats: 10,
  prices: { quad: 7999, triple: 8999, double: 10499 },
  bookingAmount: 2700,
  policy: "standard",
  minToRun: 6,
  cutoffDays: 5,
  ...patch,
});

beforeAll(async () => {
  ctx = await createTestDb();
  process.env.DATABASE_URL = "pglite://test";
  (globalThis as { __yaadigoDb?: unknown }).__yaadigoDb = ctx.db;
  o = await import("../lib/partners/offers");
  tours = await import("../lib/tours");
  catalogue = await import("../lib/cms/catalogue");
}, 60000);

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-15T06:00:00Z"));
  await ctx.reset();
  for (const key of Object.keys(store)) delete store[key];
  const { TripContentSchema } = await import("../lib/trip-model");
  const live = TripContentSchema.parse({
    title: "Chopta Tungnath trek",
    destination: "Chopta · Tungnath · Chandrashila",
    theme: "Trek",
    duration: "3N / 4D",
    summary: "A short Himalayan trek to the highest Shiva temple in the world.",
    pickups: [{ id: "dehradun", city: "Dehradun", detail: "ISBT, 6 AM", delta: 0 }],
  });
  await ctx.client.query(
    `insert into trips (id, slug, kind, status, live) values ('t1', $1, 'group', 'published', $2::jsonb)`,
    [SLUG, JSON.stringify(live)]
  );
  store.trips = [{ id: "t1", slug: SLUG, kind: "group", status: "published", live, version: 1 }];
  await ctx.client.query(
    `insert into agents (id, business_name, contact_name, email, phone, status, commission_bps) values
      ('a1', 'Himalayan Trails', 'Ravi', 'ravi@example.com', '9810000001', 'approved', 1500),
      ('a2', 'Peak Pilgrim', 'Sonia', 'sonia@example.com', '9810000002', 'approved', 1800)`
  );
  await ctx.client.query(
    `insert into trip_agents (id, trip_slug, agent_id, role, status, commission_bps, agreement_version, agreement_accepted_at) values
      ('main', $1, 'a1', 'main', 'active', 1500, 'v1', now()),
      ('backup', $1, 'a2', 'backup', 'active', 1800, 'v1', now())`,
    [SLUG]
  );
});

afterAll(async () => {
  vi.useRealTimers();
  await ctx.close();
});

async function liveDepartures() {
  const trip = await catalogue.getTrip(SLUG, { includeUnpublished: true });
  return trip?.departures ?? [];
}

async function approvedDeparture() {
  const change = await o.proposeDeparture("a1", "main", offer());
  await o.approveChange(change.id, { by: "Pankaj" });
  const [departure] = await liveDepartures();
  return departure;
}

describe("a new departure", () => {

  it("waits for review and is not on sale until approved", async () => {
    const change = await o.proposeDeparture("a1", "main", offer());
    expect(change.status).toBe("pending");
    expect(await liveDepartures()).toEqual([]);
    expect(await o.pendingReviewCount()).toBe(1);
  });

  it("goes live on approval with its prices, booking amount and policy", async () => {
    const departure = await approvedDeparture();
    expect(departure).toMatchObject({
      id: `${SLUG}-${START}`,
      start: START,
      price: 7999,
      prices: { quad: 7999, triple: 8999, double: 10499 },
      bookingAmount: 2700,
      policy: "standard",
      yaadigoSeats: 10,
      placesLeft: 18,
      seatsLeft: 10,
      agentId: "a1",
    });
    const [row] = (await ctx.client.query(`select status, departure_id from departure_changes`)).rows as {
      status: string;
      departure_id: string;
    }[];
    expect(row).toEqual({ status: "approved", departure_id: `${SLUG}-${START}` });
  });

  it("quotes each sharing type and the booking amount from the departure", async () => {
    await approvedDeparture();
    const trip = await catalogue.getTrip(SLUG, { includeUnpublished: true });
    const departure = trip!.departures[0];
    expect(tours.sharingFor(trip, departure).map((s: { id: string }) => s.id)).toEqual(["quad", "triple", "double"]);
    const quote = tours.quoteBooking({ tour: trip, departure, sharingId: "double", pickupId: "dehradun", travellers: 2 });
    expect(quote).toMatchObject({ perPerson: 10499, total: 20998, advance: 5400, balance: 15598 });
  });

  it("refuses a second pending date on the same day, and a booking amount below the floor", async () => {
    await o.proposeDeparture("a1", "main", offer());
    await expect(o.proposeDeparture("a1", "main", offer())).rejects.toThrow("already waiting for review");
    await expect(o.proposeDeparture("a1", "main", offer({ start: "2027-02-06", end: "2027-02-09", bookingAmount: 1500 }))).rejects.toThrow(
      "at least ₹1,600"
    );
  });

  it("is the main agent's to add, not the backup's", async () => {
    await expect(o.proposeDeparture("a2", "backup", offer())).rejects.toThrow("Only the main agent");
    await expect(o.proposeDeparture("a2", "main", offer())).rejects.toThrow("isn't assigned to you");
  });

  it("can be sent back, but only with a reason", async () => {
    const change = await o.proposeDeparture("a1", "main", offer());
    await expect(o.returnChange(change.id, { by: "Pankaj", note: "" })).rejects.toThrow("what to change");
    const back = await o.returnChange(change.id, { by: "Pankaj", note: "Double sharing looks high for January." });
    expect(back.status).toBe("returned");
    const view = await o.partnerDepartures("a1", "main");
    expect(view!.newDates.map((c) => c.status)).toEqual(["returned"]);
  });
});

describe("changing a live departure", () => {
  it("puts seat changes live at once with nothing to review", async () => {
    const departure = await approvedDeparture();
    const result = await o.updateDeparture("a1", "main", departure.id, offer({ capacity: 22, yaadigoSeats: 12 }));
    expect(result).toEqual({ applied: ["capacity", "yaadigoSeats"], review: [] });
    const [after] = await liveDepartures();
    expect(after).toMatchObject({ capacity: 22, yaadigoSeats: 12, placesLeft: 22, seatsLeft: 12 });
    expect(await o.pendingReviewCount()).toBe(0);
  });

  it("sends a price change to review and keeps selling the old price meanwhile", async () => {
    const departure = await approvedDeparture();
    const prices = { quad: 7999, triple: 8999, double: 10799 };
    expect(await o.updateDeparture("a1", "main", departure.id, offer({ prices }))).toEqual({ applied: [], review: ["prices"] });
    expect((await liveDepartures())[0].prices.double).toBe(10499);

    // A second edit replaces the one still waiting, rather than queueing twice.
    await o.updateDeparture("a1", "main", departure.id, offer({ prices: { ...prices, double: 10599 } }));
    const queue = await o.reviewQueue();
    expect(queue).toHaveLength(1);
    expect(queue[0]).toMatchObject({ kind: "edit", businessName: "Himalayan Trails", previous: { prices: { double: 10499 } } });

    await o.approveChange(queue[0].id, { by: "Pankaj" });
    const [after] = await liveDepartures();
    expect(after.prices.double).toBe(10599);
    expect(after.price).toBe(7999);
  });

  it("keeps seats changed after a proposal when the proposal is approved", async () => {
    const departure = await approvedDeparture();
    await o.updateDeparture("a1", "main", departure.id, offer({ policy: "flexible" }));
    await o.updateDeparture("a1", "main", departure.id, offer({ policy: "flexible", capacity: 24 }));
    const [pending] = await o.reviewQueue();
    await o.approveChange(pending.id, { by: "Pankaj" });
    expect((await liveDepartures())[0]).toMatchObject({ policy: "flexible", capacity: 24 });
  });
});

describe("offline sales", () => {
  it("block places so they cannot be sold again", async () => {
    const departure = await approvedDeparture();
    expect(await o.setOfflineSeats("a1", "main", departure.id, 5)).toEqual({ blocked: 5, seatsLeft: 13 });
    expect((await liveDepartures())[0]).toMatchObject({ blocked: 5, placesLeft: 13, seatsLeft: 10 });
    await expect(o.setOfflineSeats("a1", "main", departure.id, 19)).rejects.toThrow("Only 18 places are free");
  });

  it("count against shrinking the departure", async () => {
    const departure = await approvedDeparture();
    await o.setOfflineSeats("a1", "main", departure.id, 8);
    await expect(o.updateDeparture("a1", "main", departure.id, offer({ capacity: 6, yaadigoSeats: 6, minToRun: 2 }))).rejects.toThrow(
      "8 travellers are already booked"
    );
  });
});

describe("the agent's money", () => {
  async function paidBooking(departureId: string, collected: number, extra: Record<string, unknown> = {}) {
    (store.bookings ??= []).push({
      id: `bk_${++seq}`,
      reference: `YG-${seq}`,
      tripSlug: SLUG,
      departureId,
      name: "Asha",
      travellers: 2,
      status: "part-paid",
      total: 16000,
      advance: 5400,
      collected,
      ...extra,
    });
  }

  beforeEach(async () => {
    process.env.YAADIGO_COMMISSION_GST_BPS = "1800";
    await ctx.client.query(`update agents set gst_status = 'registered', gstin = '29ABCDE1234F1Z5' where id = 'a1'`);
  });

  afterAll(() => {
    delete process.env.YAADIGO_COMMISSION_GST_BPS;
  });

  it("sends full payments before the trip and settles booking amounts after it", async () => {
    const ledger = await import("../lib/marketplace/ledger");
    const departure = await approvedDeparture();
    await paidBooking(departure.id, 16000, { status: "paid" });
    await paidBooking(departure.id, 5400);
    // The checkout kept the commission it was sold at.
    store.seatHolds = [{ id: "h1", kind: "checkout", bookingId: store.bookings[0].id, commissionBps: 2000 }];

    const { entries, totals } = (await ledger.agentLedger("a1", { now: "2027-01-01" }))!;
    const [{ statement }] = entries;
    // Paid in full: ₹16,000 in; 20% = ₹3,200; GST ₹576. Booking amount only:
    // ₹5,400 in; 15% of ₹16,000 = ₹2,400; GST ₹432; ₹10,600 paid directly.
    expect(statement.deductions).toBe(377600 + 283200);
    expect(statement.direct).toBe(1060000);
    expect(statement.tranches.map((t) => [t.kind, t.paise])).toEqual([
      ["before", 1600000 - 377600],
      ["after", 540000 - 283200],
    ]);
    expect(statement.tranches[0].dueOn < departure.start).toBe(true);
    expect(totals.dueNow).toBe(0);
    expect(totals.upcoming).toBe(1600000 - 377600 + 540000 - 283200);
  });

  it("records a transfer, refuses more than is owed, and shows it to the agent", async () => {
    const ledger = await import("../lib/marketplace/ledger");
    const departure = await approvedDeparture();
    await paidBooking(departure.id, 16000, { status: "paid" });
    const base = { agentId: "a1", tripSlug: SLUG, departureId: departure.id, tranche: "before", paidOn: "2026-12-15" };

    await expect(ledger.recordPayout({ ...base, amount: 99999, reference: "UTR1234" }, { by: "Pankaj" })).rejects.toThrow(/Only ₹/);
    await expect(ledger.recordPayout({ ...base, amount: 1000, reference: "" }, { by: "Pankaj" })).rejects.toThrow(/UTR/);
    await expect(ledger.recordPayout({ ...base, amount: 1000, reference: "UTR1234", paidOn: "2027-02-01" }, { by: "Pankaj" })).rejects.toThrow(/future/);

    const row = await ledger.recordPayout({ ...base, amount: 5000, reference: "UTR1234" }, { by: "Pankaj" });
    expect(row.amountPaise).toBe(500000);

    const { entries, payouts } = (await ledger.agentLedger("a1", { now: "2026-12-15" }))!;
    expect(entries[0].statement.tranches[0].paid).toBe(500000);
    expect(payouts.map((p) => p.reference)).toEqual(["UTR1234"]);
    await expect(ledger.recordPayout({ ...base, amount: -6000, reference: "UTR9999", note: "Typo" }, { by: "Pankaj" })).rejects.toThrow(
      /more than was paid/
    );
  });

  it("books YaadiGo's fee and the GST on it once a part is paid out in full", async () => {
    const ledger = await import("../lib/marketplace/ledger");
    const departure = await approvedDeparture();
    await paidBooking(departure.id, 16000, { status: "paid" });
    const base = { agentId: "a1", tripSlug: SLUG, departureId: departure.id, tranche: "before", paidOn: "2026-12-15", reference: "UTR1234" };
    const fees = async () =>
      (await ctx.client.query<{ account: string; s: string }>(
        `select account, sum(amount_paise)::text s from ledger_entries where kind = 'fee' group by account order by account`,
      )).rows.map((r) => [r.account, Number(r.s)]);

    await ledger.recordPayout({ ...base, amount: 1000 }, { by: "Pankaj" });
    expect(await fees()).toEqual([]);
    await ledger.recordPayout({ ...base, amount: (1600000 - 283200) / 100 - 1000 }, { by: "Pankaj" });
    // 15% of ₹16,000 = ₹2,400 earned; ₹432 GST owed; both out of held money.
    expect(await fees()).toEqual([
      ["gst_payable", -43200],
      ["platform_fee", -240000],
      ["traveller_held", 283200],
    ]);
  });

  it("waits when the agent's GST status is unknown", async () => {
    const ledger = await import("../lib/marketplace/ledger");
    await ctx.client.query(`update agents set gst_status = 'unknown', gstin = null where id = 'a1'`);
    const departure = await approvedDeparture();
    await paidBooking(departure.id, 5400);
    const base = { agentId: "a1", tripSlug: SLUG, departureId: departure.id, tranche: "after", paidOn: "2026-12-15" };
    await expect(ledger.recordPayout({ ...base, amount: 100, reference: "UTR1234" }, { by: "Pankaj" })).rejects.toThrow(/missing/);
  });
});

describe("telling people", () => {
  it("tells staff about a new date and the agent when it goes live or comes back", async () => {
    const { emit } = await import("@/lib/crm/events");
    const calls = vi.mocked(emit).mock.calls;
    calls.length = 0;
    await approvedDeparture();
    const change = await o.proposeDeparture("a1", "main", offer({ start: "2027-02-06", end: "2027-02-09" }));
    await o.returnChange(change.id, { by: "Pankaj", note: "Price looks high" });

    expect(calls.map(([type]) => type)).toEqual(["departure.submitted", "departure.approved", "departure.submitted", "departure.returned"]);
    const [, approved] = calls[1] as [string, { agentId: string; agentMessage: string }];
    expect(approved.agentId).toBe("a1");
    expect(approved.agentMessage).toMatch(/Chopta Tungnath trek, 16 Jan 2027 is live/);
    expect((calls[3][1] as { agentMessage: string }).agentMessage).toMatch(/Price looks high/);
  });
});
