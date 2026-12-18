/**
 * Staff tracking: attendance, follow-ups, activity and incentives.
 *
 * Pure and browser-safe, so the rules can be tested without a database and
 * the check-in card can show the same words the report uses. All dates are
 * the IST calendar (lib/crm/periods.js).
 *
 * What each work mode can prove (shown to the owner on the Staff page):
 * - Office: the phone's location at check-in is compared with the office
 *   pin. Inside the radius reads "At office", outside reads "Away", and a
 *   phone that won't share its location reads "Location not shared". Phones
 *   can fake a location with special apps, so this is a strong hint, not proof.
 * - Home: the location at check-in and check-out is kept (if the person
 *   agreed to share it) so the owner can see where they started and ended,
 *   but there is no home pin to compare with. Beyond that: time with the app
 *   open (a quiet ping every few minutes while checked in) and the CRM work
 *   they logged that day. Work done is the real evidence; app time only
 *   shows the app was open.
 * Location is read only at check-in and check-out, never in the background,
 * and only after the person agrees once on the check-in card.
 */

import { istDateKey } from "@/lib/crm/periods";

const IST_MS = 330 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

export const WORK_MODES = [
  { id: "office", label: "Office", short: "Office" },
  { id: "home", label: "Work from home", short: "WFH" },
];

export const DEFAULT_RULES = {
  workStart: "10:00",
  graceMinutes: 15,
  fullDayHours: 8,
  halfDayHours: 4,
  // 0 = Sunday … 6 = Saturday, as Date#getUTCDay gives them.
  workDays: [1, 2, 3, 4, 5, 6],
  office: { name: "Office", lat: null, lng: null, radiusMeters: 200 },
  incentive: {
    // "booked": value of bookings they made; "collected": money received on them.
    basis: "booked",
    percent: 0,
    perBooking: 0,
    // Pay only on the part above each person's monthly target (set in Team).
    aboveTargetOnly: true,
  },
};

const num = (v, fallback, { min = -Infinity, max = Infinity } = {}) => {
  const n = Number(v);
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback;
};

/** Fill gaps and clamp numbers, so a half-saved form can never break the report. */
export function normaliseRules(raw = {}) {
  const r = raw ?? {};
  const d = DEFAULT_RULES;
  const time = /^([01]\d|2[0-3]):[0-5]\d$/.test(String(r.workStart ?? "")) ? r.workStart : d.workStart;
  const days = Array.isArray(r.workDays)
    ? [...new Set(r.workDays.map(Number).filter((n) => Number.isInteger(n) && n >= 0 && n <= 6))].sort()
    : d.workDays;
  const office = r.office ?? {};
  const lat = office.lat === "" || office.lat == null ? null : num(office.lat, null, { min: -90, max: 90 });
  const lng = office.lng === "" || office.lng == null ? null : num(office.lng, null, { min: -180, max: 180 });
  const inc = r.incentive ?? {};
  return {
    workStart: time,
    graceMinutes: num(r.graceMinutes, d.graceMinutes, { min: 0, max: 180 }),
    fullDayHours: num(r.fullDayHours, d.fullDayHours, { min: 1, max: 16 }),
    halfDayHours: num(r.halfDayHours, d.halfDayHours, { min: 0.5, max: 12 }),
    workDays: days,
    office: {
      name: String(office.name ?? d.office.name).slice(0, 60) || d.office.name,
      lat: lat === null || lng === null ? null : lat,
      lng: lat === null || lng === null ? null : lng,
      radiusMeters: num(office.radiusMeters, d.office.radiusMeters, { min: 50, max: 5000 }),
    },
    incentive: {
      basis: inc.basis === "collected" ? "collected" : "booked",
      percent: num(inc.percent, 0, { min: 0, max: 100 }),
      perBooking: Math.round(num(inc.perBooking, 0, { min: 0, max: 1_000_000 })),
      aboveTargetOnly: inc.aboveTargetOnly === undefined ? true : Boolean(inc.aboveTargetOnly),
    },
  };
}

/** Metres between two points (haversine). */
export function distanceMeters(a, b) {
  const R = 6_371_000;
  const rad = (x) => (x * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return Math.round(2 * R * Math.asin(Math.sqrt(h)));
}

/**
 * Where an office check-in happened, relative to the office pin. Only the
 * distance is kept, never the coordinates.
 */
export function placeCheck(location, rules) {
  const office = rules.office;
  if (!location || !Number.isFinite(location.lat) || !Number.isFinite(location.lng)) return { place: "not-shared" };
  if (office.lat === null || office.lng === null) return { place: "no-office-pin" };
  const meters = distanceMeters(location, office);
  const accuracy = Number.isFinite(location.accuracy) ? Math.round(location.accuracy) : null;
  return { place: meters <= office.radiusMeters ? "at-office" : "away", meters, accuracy };
}

export const PLACE_LABELS = {
  "at-office": "At office",
  away: "Away from office",
  "not-shared": "Location not shared",
  "no-office-pin": "Office pin not set",
  home: "Location not shared",
  "home-shared": "Location shared",
};

/** A Google Maps link for a saved check-in point, or null. */
export function mapLink(loc) {
  if (!loc || !Number.isFinite(loc.lat) || !Number.isFinite(loc.lng)) return null;
  return `https://www.google.com/maps?q=${loc.lat},${loc.lng}`;
}

/** Minutes past IST midnight for an instant. */
function istMinutes(iso) {
  const t = new Date(new Date(iso).getTime() + IST_MS);
  return t.getUTCHours() * 60 + t.getUTCMinutes();
}

function startMinutes(rules) {
  const [h, m] = rules.workStart.split(":").map(Number);
  return h * 60 + m;
}

/** The IST weekday (0 = Sunday) of a "2026-12-18" key. */
export function weekdayOf(dateKey) {
  return new Date(`${dateKey}T00:00:00Z`).getUTCDay();
}

/** Every IST date key from since (inclusive) to until (exclusive). */
export function dateKeys(since, until) {
  const keys = [];
  for (let t = new Date(since).getTime(); t < new Date(until).getTime(); t += DAY_MS) keys.push(istDateKey(new Date(t)));
  return [...new Set(keys)];
}

/** Hours worked on one record. An open day (no check-out) counts up to its last app ping. */
export function hoursOf(record) {
  if (!record?.checkInAt) return 0;
  const end = record.checkOutAt ?? record.lastSeenAt ?? record.checkInAt;
  const ms = Math.max(0, new Date(end).getTime() - new Date(record.checkInAt).getTime());
  return Math.round((ms / 3_600_000) * 10) / 10;
}

/**
 * One person's day.
 * status: present | late | half | absent | off (not a work day) | upcoming
 */
export function dayStatus(record, dateKey, rules, { today }) {
  const workDay = rules.workDays.includes(weekdayOf(dateKey));
  if (!record?.checkInAt) {
    if (dateKey > today) return { status: "upcoming", hours: 0 };
    if (!workDay) return { status: "off", hours: 0 };
    // Today is not over: no check-in yet is "not in yet", shown as absent only once the day ends.
    if (dateKey === today) return { status: "not-in", hours: 0 };
    return { status: "absent", hours: 0 };
  }
  const hours = hoursOf(record);
  const late = istMinutes(record.checkInAt) > startMinutes(rules) + rules.graceMinutes;
  const closed = Boolean(record.checkOutAt) || dateKey < today;
  let status = late ? "late" : "present";
  if (closed && hours < rules.halfDayHours) status = "half";
  return { status, hours, late, mode: record.mode ?? "office", place: record.place ?? null, workDay };
}

export const STATUS_LETTER = { present: "P", late: "L", half: "H", absent: "A", off: "–", upcoming: "", "not-in": "" };

/** Attendance totals for one person over a set of days. */
export function attendanceSummary(records, keys, rules, { today }) {
  const byDay = new Map(records.map((r) => [r.date, r]));
  const out = { present: 0, late: 0, half: 0, absent: 0, office: 0, home: 0, hours: 0, workDays: 0, checkIns: [] };
  for (const key of keys) {
    const s = dayStatus(byDay.get(key), key, rules, { today });
    if (rules.workDays.includes(weekdayOf(key)) && key <= today) out.workDays += 1;
    if (s.status === "absent") out.absent += 1;
    if (["present", "late", "half"].includes(s.status)) {
      out.present += 1;
      if (s.status === "late") out.late += 1;
      if (s.status === "half") out.half += 1;
      if (s.mode === "home") out.home += 1;
      else out.office += 1;
      out.hours += s.hours;
      out.checkIns.push(istMinutes(byDay.get(key).checkInAt));
    }
  }
  out.hours = Math.round(out.hours * 10) / 10;
  out.averageCheckIn = out.checkIns.length
    ? (() => {
        const m = Math.round(out.checkIns.reduce((a, b) => a + b, 0) / out.checkIns.length);
        return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
      })()
    : null;
  delete out.checkIns;
  return out;
}

/** Event types that are a person working a lead (not the system reminding them). */
export const WORK_EVENTS = new Set([
  "lead.call",
  "lead.note",
  "lead.stage",
  "lead.followup",
  "lead.brief",
  "lead.assigned",
  "quotation.created",
  "quotation.sent",
  "quotation.revised",
  "booking.created",
  "payment.received",
]);

export const EVENT_LABELS = {
  "lead.call": "Logged a call",
  "lead.note": "Added a note",
  "lead.stage": "Moved a lead",
  "lead.followup": "Set a follow-up",
  "lead.brief": "Updated a lead's trip details",
  "lead.assigned": "Assigned a lead",
  "quotation.created": "Made a quote",
  "quotation.sent": "Sent a quote",
  "quotation.revised": "Revised a quote",
  "booking.created": "Made a booking",
  "payment.received": "Recorded a payment",
  "attendance.in": "Checked in",
  "attendance.out": "Checked out",
};

/**
 * Follow-ups per person. A reminder that came due ("lead.followup.due") counts
 * as done when the lead's owner worked that lead between two hours before
 * the reminder and a day after it; missed once that day passes with nothing;
 * otherwise still open.
 */
export function followUpStats(events, { now = new Date() } = {}) {
  const worked = new Map(); // `${ownerId} ${leadId}` → [times]
  for (const e of events) {
    if (!e.actorId || !e.leadId || !WORK_EVENTS.has(e.type)) continue;
    const key = `${e.actorId} ${e.leadId}`;
    if (!worked.has(key)) worked.set(key, []);
    worked.get(key).push(new Date(e.at).getTime());
  }
  const stats = new Map();
  for (const e of events) {
    if (e.type !== "lead.followup.due" || !e.ownerId || !e.leadId) continue;
    const s = stats.get(e.ownerId) ?? { due: 0, done: 0, missed: 0, open: 0 };
    const t = new Date(e.at).getTime();
    const times = worked.get(`${e.ownerId} ${e.leadId}`) ?? [];
    s.due += 1;
    if (times.some((x) => x >= t - 2 * 3_600_000 && x <= t + DAY_MS)) s.done += 1;
    else if (now.getTime() > t + DAY_MS) s.missed += 1;
    else s.open += 1;
    stats.set(e.ownerId, s);
  }
  return stats;
}

/** Work actions per person, and on which days they did any. */
export function workByPerson(events) {
  const out = new Map();
  for (const e of events) {
    if (!e.actorId || !WORK_EVENTS.has(e.type)) continue;
    const s = out.get(e.actorId) ?? { actions: 0, leadsTouched: new Set(), days: new Map() };
    s.actions += 1;
    if (e.leadId) s.leadsTouched.add(e.leadId);
    const day = istDateKey(new Date(e.at));
    s.days.set(day, (s.days.get(day) ?? 0) + 1);
    out.set(e.actorId, s);
  }
  return out;
}

/** Leads assigned in the period that the owner has worked at least once. */
export function contactedCount(assignedLeads, ownerId, events) {
  const touched = new Set(events.filter((e) => e.actorId === ownerId && e.leadId && WORK_EVENTS.has(e.type) && e.type !== "lead.assigned").map((e) => e.leadId));
  return assignedLeads.filter((l) => touched.has(l.id)).length;
}

/**
 * What a person earned under the incentive rule for the period.
 * `target` is their monthly target already scaled to the period (or null).
 */
export function incentiveFor({ bookedValue = 0, collected = 0, bookings = 0, target = null }, rules) {
  const rule = rules.incentive;
  const value = rule.basis === "collected" ? collected : bookedValue;
  const eligible = rule.aboveTargetOnly && target ? Math.max(0, value - target) : rule.aboveTargetOnly ? 0 : value;
  const share = Math.round((eligible * rule.percent) / 100);
  // Per-booking money follows the same gate: above target only means nothing until the target is met.
  const gateOpen = !rule.aboveTargetOnly || (target ? value >= target : false);
  const perBooking = gateOpen ? bookings * rule.perBooking : 0;
  return {
    amount: share + perBooking,
    eligible,
    needsTarget: rule.aboveTargetOnly && !target && (rule.percent > 0 || rule.perBooking > 0),
    ruleSet: rule.percent > 0 || rule.perBooking > 0,
  };
}

/** "2026-12" → { since, until } as IST instants. */
export function monthRange(monthKey) {
  const m = /^(\d{4})-(\d{2})$/.exec(String(monthKey ?? ""));
  if (!m) return null;
  const y = Number(m[1]);
  const mo = Number(m[2]) - 1;
  if (mo < 0 || mo > 11) return null;
  return { since: new Date(Date.UTC(y, mo, 1) - IST_MS), until: new Date(Date.UTC(y, mo + 1, 1) - IST_MS) };
}
