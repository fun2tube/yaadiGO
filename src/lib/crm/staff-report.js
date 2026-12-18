import "server-only";

import { listUsers } from "@/lib/cms/users";
import { listLeads } from "@/lib/crm/leads";
import { listQuotations } from "@/lib/crm/quotations";
import { listBookings } from "@/lib/cms/bookings";
import { listEvents } from "@/lib/crm/events";
import { listRecords } from "@/lib/cms/records";
import { PAYMENTS } from "@/lib/crm/payments";
import { computeReport } from "@/lib/crm/analytics";
import { istDateKey, inPeriod } from "@/lib/crm/periods";
import { getStaffRules, listAttendance } from "@/lib/crm/attendance";
import {
  attendanceSummary,
  contactedCount,
  dateKeys,
  dayStatus,
  followUpStats,
  incentiveFor,
  workByPerson,
  EVENT_LABELS,
  WORK_EVENTS,
} from "@/lib/crm/staff-shared";

/**
 * The Staff page: one row per team member for a period. Sales figures come
 * from the same scorecard as Reports (lib/crm/analytics.js), so the two
 * pages always agree; attendance, follow-ups, work actions and incentives
 * are added here.
 */
export async function buildStaffReport({ period, now = new Date() }) {
  const since = new Date(period.since.getTime() - 400 * 86_400_000);
  const [users, leads, quotations, bookings, payments, events, attendance, rules] = await Promise.all([
    listUsers({ includeInactive: true }),
    listLeads(),
    listQuotations(),
    listBookings(),
    listRecords(PAYMENTS),
    listEvents({ since }),
    listAttendance({ sinceKey: istDateKey(period.since), untilKey: istDateKey(period.until) }),
    getStaffRules(),
  ]);

  const scorecard = computeReport({ users, leads, quotations, bookings, payments: payments ?? [], events, period, now });
  const sales = new Map(scorecard.team.map((r) => [r.id, r]));
  const inRange = events.filter((e) => inPeriod(e.at, period));
  const follow = followUpStats(inRange, { now });
  const work = workByPerson(inRange);
  const today = istDateKey(now);
  const keys = dateKeys(period.since, period.until);

  const staff = users.filter((u) => u.status === "active" || sales.has(u.id) || attendance.some((a) => a.userId === u.id));
  const rows = staff.map((u) => {
    const s = sales.get(u.id) ?? {};
    const assignedLeads = leads.filter((l) => l.ownerId === u.id && inPeriod(l.receivedAt ?? l.createdAt, period));
    const mine = attendance.filter((a) => a.userId === u.id);
    const target = u.monthlyTarget ? Math.round((u.monthlyTarget * period.days) / 30) : null;
    const f = follow.get(u.id) ?? { due: 0, done: 0, missed: 0, open: 0 };
    const w = work.get(u.id);
    const appMinutes = mine.reduce((sum, r) => sum + (r.appMinutes ?? 0), 0);
    const row = {
      id: u.id,
      name: u.name ?? u.email,
      role: u.role,
      active: u.status === "active",
      assigned: assignedLeads.length,
      contacted: contactedCount(assignedLeads, u.id, inRange),
      converted: s.won ?? 0,
      firstReplyMinutes: s.firstResponseMedian ?? null,
      quotesSent: s.quotesSent ?? 0,
      bookings: s.bookings ?? 0,
      bookedValue: s.bookedValue ?? 0,
      collected: s.collected ?? 0,
      target,
      targetPercent: target ? Math.round(((s.bookedValue ?? 0) / target) * 100) : null,
      followUps: f,
      actions: w?.actions ?? 0,
      leadsTouched: w?.leadsTouched.size ?? 0,
      attendance: attendanceSummary(mine, keys, rules, { today }),
      appHours: Math.round((appMinutes / 60) * 10) / 10,
    };
    row.incentive = incentiveFor(row, rules);
    return row;
  });
  rows.sort((a, b) => b.bookedValue - a.bookedValue || b.actions - a.actions || a.name.localeCompare(b.name));
  return { period, rules, rows, today };
}

/** Today's board: who is in, where, since when, and how much work they've logged. */
export async function buildToday({ now = new Date() } = {}) {
  const today = istDateKey(now);
  const [users, rows, rules, events] = await Promise.all([
    listUsers(),
    listAttendance({ sinceKey: today, untilKey: `${today}~` }),
    getStaffRules(),
    listEvents({ since: new Date(now.getTime() - 86_400_000) }),
  ]);
  const work = workByPerson(events.filter((e) => istDateKey(new Date(e.at)) === today));
  return users.map((u) => {
    const r = rows.find((x) => x.userId === u.id) ?? null;
    return { id: u.id, name: u.name ?? u.email, role: u.role, record: r, day: dayStatus(r, today, rules, { today }), actions: work.get(u.id)?.actions ?? 0 };
  });
}

/** The monthly sheet: a status per person per day. */
export async function buildMonthSheet({ since, until, now = new Date() }) {
  const today = istDateKey(now);
  const keys = dateKeys(since, until);
  const [users, rows, rules] = await Promise.all([
    listUsers({ includeInactive: true }),
    listAttendance({ sinceKey: keys[0], untilKey: istDateKey(until) }),
    getStaffRules(),
  ]);
  const people = users.filter((u) => u.status === "active" || rows.some((r) => r.userId === u.id));
  return {
    keys,
    rules,
    people: people.map((u) => {
      const mine = rows.filter((r) => r.userId === u.id);
      const byDay = new Map(mine.map((r) => [r.date, r]));
      return {
        id: u.id,
        name: u.name ?? u.email,
        days: keys.map((k) => ({ date: k, ...dayStatus(byDay.get(k), k, rules, { today }), record: byDay.get(k) ?? null })),
        summary: attendanceSummary(mine, keys, rules, { today }),
      };
    }),
  };
}

/** Who did what, newest first. */
export async function buildActivity({ period, userId, limit = 400 }) {
  const events = await listEvents({ since: period.since, until: period.until });
  return events
    .filter((e) => e.actorId && (WORK_EVENTS.has(e.type) || e.type.startsWith("attendance.")))
    .filter((e) => !userId || e.actorId === userId)
    .reverse()
    .slice(0, limit)
    .map((e) => ({
      id: e.id,
      at: e.at,
      who: e.actorName ?? e.actorId,
      actorId: e.actorId,
      what: EVENT_LABELS[e.type] ?? e.type,
      detail: e.payload?.summary ?? e.payload?.customerName ?? (e.payload?.mode ? (e.payload.mode === "home" ? "Work from home" : "Office") : ""),
      leadId: e.leadId ?? null,
      amount: e.amount ?? null,
    }));
}
