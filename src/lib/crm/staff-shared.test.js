import { describe, expect, it } from "vitest";
import {
  normaliseRules,
  placeCheck,
  dayStatus,
  attendanceSummary,
  followUpStats,
  incentiveFor,
  monthRange,
  mapLink,
  dateKeys,
} from "./staff-shared";

// 2026-12-18 is a Friday. IST = UTC+5:30, so 10:00 IST = 04:30Z.
const ist = (date, hhmm) => {
  const [h, m] = hhmm.split(":").map(Number);
  return new Date(Date.UTC(...date.split("-").map((n, i) => (i === 1 ? Number(n) - 1 : Number(n))), h, m) - 330 * 60000).toISOString();
};
const rules = normaliseRules({ office: { lat: 28.6, lng: 77.2, radiusMeters: 200 } });

describe("normaliseRules", () => {
  it("fills defaults and clamps", () => {
    const r = normaliseRules({ workStart: "25:00", graceMinutes: -5, incentive: { percent: 500 }, workDays: [1, 9, "2"] });
    expect(r.workStart).toBe("10:00");
    expect(r.graceMinutes).toBe(0);
    expect(r.incentive.percent).toBe(100);
    expect(r.incentive.aboveTargetOnly).toBe(true);
    expect(r.workDays).toEqual([1, 2]);
    expect(r.office.lat).toBeNull();
  });
});

describe("placeCheck", () => {
  it("tells office from away and handles missing data", () => {
    expect(placeCheck({ lat: 28.6005, lng: 77.2 }, rules).place).toBe("at-office");
    expect(placeCheck({ lat: 28.7, lng: 77.2 }, rules).place).toBe("away");
    expect(placeCheck(null, rules).place).toBe("not-shared");
    expect(placeCheck({ lat: 1, lng: 1 }, normaliseRules({})).place).toBe("no-office-pin");
  });
});

describe("dayStatus", () => {
  const today = "2026-12-18";
  it("on time, late, half day", () => {
    const onTime = { checkInAt: ist("2026-12-17", "10:05"), checkOutAt: ist("2026-12-17", "18:30"), mode: "office" };
    expect(dayStatus(onTime, "2026-12-17", rules, { today }).status).toBe("present");
    const late = { checkInAt: ist("2026-12-17", "10:30"), checkOutAt: ist("2026-12-17", "19:00"), mode: "home" };
    const s = dayStatus(late, "2026-12-17", rules, { today });
    expect(s.status).toBe("late");
    expect(s.mode).toBe("home");
    const half = { checkInAt: ist("2026-12-17", "10:00"), checkOutAt: ist("2026-12-17", "12:00") };
    expect(dayStatus(half, "2026-12-17", rules, { today }).status).toBe("half");
  });
  it("absent, off, not in yet, upcoming", () => {
    expect(dayStatus(null, "2026-12-17", rules, { today }).status).toBe("absent");
    expect(dayStatus(null, "2026-12-13", rules, { today }).status).toBe("off"); // Sunday
    expect(dayStatus(null, today, rules, { today }).status).toBe("not-in");
    expect(dayStatus(null, "2026-12-19", rules, { today }).status).toBe("upcoming");
  });
});

describe("attendanceSummary", () => {
  it("counts office and WFH days", () => {
    const keys = ["2026-12-14", "2026-12-15", "2026-12-16"];
    const records = [
      { date: "2026-12-14", checkInAt: ist("2026-12-14", "09:55"), checkOutAt: ist("2026-12-14", "18:00"), mode: "office" },
      { date: "2026-12-15", checkInAt: ist("2026-12-15", "10:40"), checkOutAt: ist("2026-12-15", "18:40"), mode: "home" },
    ];
    const s = attendanceSummary(records, keys, rules, { today: "2026-12-18" });
    expect(s).toMatchObject({ present: 2, office: 1, home: 1, late: 1, absent: 1, workDays: 3 });
    expect(s.hours).toBeCloseTo(16.1, 1);
  });
});

describe("followUpStats", () => {
  it("done, missed and open", () => {
    const now = new Date(ist("2026-12-18", "12:00"));
    const events = [
      { type: "lead.followup.due", ownerId: "u1", leadId: "a", at: ist("2026-12-16", "10:00") },
      { type: "lead.call", actorId: "u1", leadId: "a", at: ist("2026-12-16", "11:00") },
      { type: "lead.followup.due", ownerId: "u1", leadId: "b", at: ist("2026-12-16", "10:00") },
      { type: "lead.followup.due", ownerId: "u1", leadId: "c", at: ist("2026-12-18", "10:00") },
    ];
    expect(followUpStats(events, { now }).get("u1")).toEqual({ due: 3, done: 1, missed: 1, open: 1 });
  });
});

describe("incentiveFor", () => {
  it("pays nothing until a rate is set", () => {
    expect(incentiveFor({ bookedValue: 100000, target: 50000 }, rules).amount).toBe(0);
  });
  it("pays on the part above target", () => {
    const r = normaliseRules({ incentive: { percent: 2, perBooking: 500 } });
    const out = incentiveFor({ bookedValue: 150000, bookings: 3, target: 100000 }, r);
    expect(out.amount).toBe(1000 + 1500);
    expect(incentiveFor({ bookedValue: 90000, bookings: 3, target: 100000 }, r).amount).toBe(0);
    expect(incentiveFor({ bookedValue: 90000, bookings: 3, target: null }, r).needsTarget).toBe(true);
  });
  it("can pay on everything", () => {
    const r = normaliseRules({ incentive: { percent: 1, aboveTargetOnly: false, basis: "collected" } });
    expect(incentiveFor({ bookedValue: 1, collected: 50000 }, r).amount).toBe(500);
  });
});

describe("dates and links", () => {
  it("month range and keys are IST", () => {
    const m = monthRange("2026-12");
    expect(dateKeys(m.since, m.until)).toHaveLength(31);
    expect(dateKeys(m.since, m.until)[0]).toBe("2026-12-01");
    expect(monthRange("2026-13")).toBeNull();
  });
  it("map link only for a real point", () => {
    expect(mapLink({ lat: 28.6, lng: 77.2 })).toBe("https://www.google.com/maps?q=28.6,77.2");
    expect(mapLink(null)).toBeNull();
  });
});
