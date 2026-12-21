import { describe, it, expect } from "vitest";
import { nextReminderStep, MAX_REMINDERS } from "./follow-ups";

const DAY = 86400000;
const now = Date.parse("2026-12-21T10:00:00Z");
const at = (msAgo) => new Date(now - msAgo).toISOString();

describe("quote reminders: one a day, two at most", () => {
  it("sends nothing before day 2", () => {
    expect(nextReminderStep([], 1, now)).toBeNull();
  });
  it("sends the first on day 2", () => {
    expect(nextReminderStep([], 2, now)).toBe(1);
  });
  it("never sends a second within a day of the first", () => {
    expect(nextReminderStep([{ step: 1, at: at(60 * 60 * 1000) }], 2, now)).toBeNull();
    expect(nextReminderStep([{ step: 1, at: at(23 * 60 * 60 * 1000) }], 3, now)).toBeNull();
  });
  it("sends the second a day later", () => {
    expect(nextReminderStep([{ step: 1, at: at(DAY) }], 3, now)).toBe(2);
  });
  it("stops after two, however old the quote gets", () => {
    const two = [{ step: 1, at: at(5 * DAY) }, { step: 2, at: at(4 * DAY) }];
    expect(MAX_REMINDERS).toBe(2);
    expect(nextReminderStep(two, 9, now)).toBeNull();
    expect(nextReminderStep(two, 30, now)).toBeNull();
  });
  it("an hourly job sends exactly two over a week", () => {
    const sent = [];
    const sentAt = now;
    for (let h = 0; h < 24 * 7; h++) {
      const t = sentAt + h * 3600000;
      const age = Math.floor((t - sentAt) / DAY);
      const step = nextReminderStep(sent, age, t);
      if (step) sent.push({ step, at: new Date(t).toISOString() });
    }
    expect(sent.map((r) => r.step)).toEqual([1, 2]);
    expect(Date.parse(sent[1].at) - Date.parse(sent[0].at)).toBeGreaterThanOrEqual(DAY);
  });
});
