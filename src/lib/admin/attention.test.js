import { describe, it, expect } from "vitest";
import { attentionItems, upcomingDepartures, waited } from "@/lib/admin/attention";

const NOW = Date.parse("2026-12-15T06:00:00Z");
const hoursAgo = (h) => new Date(NOW - h * 3_600_000).toISOString();
const hoursAhead = (h) => new Date(NOW + h * 3_600_000).toISOString();
const ALL = { leads: true, bookings: true, partners: true, catalogue: true };

const keys = (result) => result.items.map((i) => i.key);

describe("attentionItems", () => {
  it("shows nothing to do on a quiet day, and lists what it checked", () => {
    const result = attentionItems({ can: ALL }, { now: NOW });
    expect(result.items).toEqual([]);
    expect(result.clear).toContain("Seat requests");
    expect(result.clear).toContain("Departure reviews");
    expect(result.clear).toContain("New leads");
  });

  it("leaves out what this person cannot open", () => {
    const data = {
      can: { leads: true },
      leads: [{ status: "new", name: "Riya", receivedAt: hoursAgo(3) }],
      bookings: [{ status: "requested", createdAt: hoursAgo(2) }],
      reviews: 4,
    };
    const result = attentionItems(data, { now: NOW });
    expect(keys(result)).toEqual(["leads"]);
    expect(result.clear).not.toContain("Departure reviews");
  });

  it("turns a seat request red once it has waited a day", () => {
    const fresh = attentionItems(
      { can: ALL, bookings: [{ status: "requested", name: "Aisha", createdAt: hoursAgo(5) }] },
      { now: NOW }
    );
    expect(fresh.items[0]).toMatchObject({ key: "requests", tone: "warn", count: 1 });
    expect(fresh.items[0].hint).toBe("Aisha has waited 5 h");

    const stale = attentionItems(
      {
        can: ALL,
        bookings: [
          { status: "requested", name: "Late", createdAt: hoursAgo(30) },
          { status: "requested", name: "New", createdAt: hoursAgo(1) },
        ],
      },
      { now: NOW }
    );
    expect(stale.items[0]).toMatchObject({ tone: "danger", count: 2 });
    expect(stale.items[0].hint).toBe("Late has waited 30 h");
  });

  it("counts only active holds that run out within the warning window", () => {
    const holds = [
      { status: "active", name: "Kabir", seats: 2, expiresAt: hoursAhead(3) },
      { status: "active", name: "Later", seats: 1, expiresAt: hoursAhead(30) },
      { status: "active", name: "Gone", seats: 1, expiresAt: hoursAgo(1) },
      { status: "released", name: "Done", seats: 1, expiresAt: hoursAhead(2) },
    ];
    const result = attentionItems({ can: ALL, holds }, { now: NOW });
    const item = result.items.find((i) => i.key === "holds");
    expect(item.count).toBe(1);
    expect(item.hint).toBe("Kabir's 2 seats go back on sale in 3 h");
  });

  it("adds up advances still owed in rupees", () => {
    const bookings = [
      { status: "confirmed", advance: 5000 },
      { status: "confirmed", advance: 7500 },
      { status: "paid", advance: 9000 },
    ];
    const item = attentionItems({ can: ALL, bookings }, { now: NOW }).items.find((i) => i.key === "unpaid");
    expect(item.count).toBe(2);
    expect(item.hint).toBe("₹12,500 still to come in");
  });

  it("finds live trips with no main agent and papers waiting", () => {
    const data = {
      can: ALL,
      board: [
        { slug: "a", title: "Chopta", status: "published", main: { agentId: "x" } },
        { slug: "b", title: "Kedarkantha", status: "published", main: null },
        { slug: "c", title: "Draft trip", status: "draft", main: null },
      ],
      agents: [
        { businessName: "Himalayan Trails", kyc: { waiting: 2 } },
        { businessName: "Peak Pilgrim", kyc: { waiting: 0 } },
      ],
      reviews: 3,
    };
    const result = attentionItems(data, { now: NOW });
    expect(result.items.find((i) => i.key === "no-agent")).toMatchObject({ count: 1, hint: "Kedarkantha" });
    expect(result.items.find((i) => i.key === "papers")).toMatchObject({ count: 2, hint: "From Himalayan Trails" });
    expect(result.items.find((i) => i.key === "reviews").count).toBe(3);
  });

  it("puts red before amber before the rest", () => {
    const data = {
      can: ALL,
      leads: [{ status: "new", createdAt: hoursAgo(1) }],
      bookings: [{ status: "requested", createdAt: hoursAgo(40) }, { status: "confirmed", advance: 100 }],
      reviews: 1,
    };
    const tones = attentionItems(data, { now: NOW }).items.map((i) => i.tone);
    expect(tones).toEqual(["danger", "warn", "info", "info"]);
  });

  it("flags departures short of their minimum group and nearly full ones", () => {
    const trips = [
      {
        slug: "chopta",
        title: "Chopta",
        departureCount: 2,
        departures: [
          { id: "d1", atRisk: true, booked: 3, minToRun: 8, status: "available" },
          { id: "d2", status: "filling", seatsLeft: 2 },
        ],
      },
      { slug: "spiti", title: "Spiti", departureCount: 0, departures: [] },
    ];
    const result = attentionItems({ can: ALL, trips }, { now: NOW });
    expect(result.items.find((i) => i.key === "at-risk").hint).toBe("Chopta: 3 of 8 needed");
    expect(result.items.find((i) => i.key === "filling").hint).toBe("Chopta: 2 left");
    expect(result.items.find((i) => i.key === "no-dates").hint).toBe("Spiti");
  });
});

describe("upcomingDepartures", () => {
  const trips = [
    {
      slug: "chopta",
      title: "Chopta",
      departures: [
        { id: "past", start: "2026-12-10", status: "completed", capacity: 10 },
        { id: "soon", start: "2026-12-19", status: "available", capacity: 12, booked: 6, held: 2, blocked: 1, seatsLeft: 3 },
        { id: "far", start: "2027-02-01", status: "available", capacity: 12 },
      ],
    },
    {
      slug: "tosh",
      title: "Tosh",
      departures: [
        { id: "today", start: "2026-12-15", status: "closed", capacity: 10, booked: 10, seatsLeft: 0 },
        { id: "off", start: "2026-12-20", status: "cancelled", capacity: 10 },
      ],
    },
  ];

  it("keeps the next two weeks, soonest first, counting every taken seat", () => {
    const rows = upcomingDepartures(trips, { now: NOW });
    expect(rows.map((r) => r.id)).toEqual(["tosh:today", "chopta:soon"]);
    // The batch page is /admin/departures/[slug]/[id]: the row carries both halves.
    expect(rows.map((r) => `${r.tripSlug}/${r.departureId}`)).toEqual(["tosh/today", "chopta/soon"]);
    expect(rows[1]).toMatchObject({ taken: 9, capacity: 12, seatsLeft: 3, fill: 0.75 });
    expect(rows[0].fill).toBe(1);
  });
});

describe("waited", () => {
  it("speaks in hours, then days", () => {
    expect(waited(hoursAgo(0.2), NOW)).toBe("under an hour");
    expect(waited(hoursAgo(26), NOW)).toBe("26 h");
    expect(waited(hoursAgo(80), NOW)).toBe("3 d");
    expect(waited(null, NOW)).toBeNull();
  });
});
