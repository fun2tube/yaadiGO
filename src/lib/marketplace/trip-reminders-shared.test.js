import { describe, expect, it } from "vitest";
import { remindersDue, tripReminderSettings } from "./trip-reminders-shared";

const settings = tripReminderSettings({});
const entry = (over = {}) => ({
  agent: { id: "a1" },
  tripSlug: "spiti",
  tripTitle: "Spiti",
  departure: { id: "d1", start: "2027-01-10", end: "2027-01-14" },
  statement: {
    rows: [{ id: "b1", status: "part-paid" }, { id: "b2", status: "cancelled" }],
    tranches: [{ kind: "after", dueOn: "2027-01-16", due: false, owed: 46000 }],
  },
  ...over,
});
const types = (list) => list.map((d) => `${d.type}:${d.row?.id ?? d.key}`);

describe("remindersDue", () => {
  it("reads its days from settings", () => {
    expect(settings).toEqual({ beforeDays: 3, reviewAfterDays: 1 });
    expect(tripReminderSettings({ YAADIGO_TRIP_REMINDER_DAYS: "5" }).beforeDays).toBe(5);
  });

  it("reminds live bookings in the days before the start, once", () => {
    expect(types(remindersDue({ entries: [entry()], today: "2027-01-06", settings }))).toEqual([]);
    expect(types(remindersDue({ entries: [entry()], today: "2027-01-07", settings }))).toEqual(["trip.upcoming:b1"]);
    expect(remindersDue({ entries: [entry()], today: "2027-01-08", settings, sent: new Set(["trip.upcoming:b1"]) })).toEqual([]);
    expect(types(remindersDue({ entries: [entry()], today: "2027-01-11", settings }))).toEqual([]);
  });

  it("asks for a review after the end, not weeks later", () => {
    expect(types(remindersDue({ entries: [entry()], today: "2027-01-15", settings }))).toEqual(["trip.review_ask:b1"]);
    expect(types(remindersDue({ entries: [entry()], today: "2027-01-25", settings }))).toEqual([]);
  });

  it("flags a payout that is due and owed, once per part", () => {
    const e = entry({ statement: { rows: [], tranches: [{ kind: "after", dueOn: "2027-01-16", due: true, owed: 46000 }] } });
    const [d] = remindersDue({ entries: [e], today: "2027-01-16", settings });
    expect(d.type).toBe("payout.due");
    expect(remindersDue({ entries: [e], today: "2027-01-17", settings, sent: new Set([`payout.due:${d.key}`]) })).toEqual([]);
  });
});
