import "server-only";

import { getRecord, listRecords, upsertBy, updateRecord } from "@/lib/cms/records";
import { istDateKey } from "@/lib/crm/periods";
import { emit } from "@/lib/crm/events";
import { normaliseRules, placeCheck, WORK_MODES } from "@/lib/crm/staff-shared";

/**
 * Check-in and check-out from the admin app, one record per person per IST
 * day. The phone's location is read only at those two moments, and only after
 * the person has agreed once to the notice on the check-in card (kept as
 * `consent <userId>` in staffRules). There is no background tracking. Office
 * days also keep the distance from the office pin. While the app is open a
 * ping every few minutes moves `lastSeenAt` and adds to `appMinutes`, which
 * is the honest limit of what an app can show.
 */

export const ATTENDANCE = "attendance";
export const STAFF_RULES = "staffRules";

// A ping more than this after the last one starts a new stretch rather than
// counting the gap as time in the app.
const PING_GAP_MIN = 12;

export async function getStaffRules() {
  const rows = (await listRecords(STAFF_RULES)) ?? [];
  return normaliseRules(rows.find((r) => r.key === "rules") ?? {});
}

export async function saveStaffRules(patch) {
  const rules = normaliseRules(patch);
  await upsertBy(STAFF_RULES, "key", "rules", { ...rules });
  return rules;
}

const dayKeyOf = (userId, date) => `${userId} ${date}`;

export async function todayFor(userId, now = new Date()) {
  const date = istDateKey(now);
  const rows = (await listRecords(ATTENDANCE)) ?? [];
  return rows.find((r) => r.dayKey === dayKeyOf(userId, date)) ?? null;
}

/** Every attendance row with a date in [sinceKey, untilKey). */
export async function listAttendance({ sinceKey, untilKey } = {}) {
  const rows = (await listRecords(ATTENDANCE)) ?? [];
  return rows.filter((r) => (!sinceKey || r.date >= sinceKey) && (!untilKey || r.date < untilKey));
}

const consentKey = (userId) => `consent ${userId}`;

/** When this person agreed to share their location at check-in and check-out, or null. */
export async function getLocationConsent(userId) {
  const rows = (await listRecords(STAFF_RULES)) ?? [];
  const row = rows.find((r) => r.key === consentKey(userId));
  return row?.agreedAt && !row.withdrawnAt ? row.agreedAt : null;
}

export async function setLocationConsent(user, agree, now = new Date()) {
  await upsertBy(STAFF_RULES, "key", consentKey(user.id), agree
    ? { userId: user.id, agreedAt: now.toISOString(), withdrawnAt: null }
    : { userId: user.id, withdrawnAt: now.toISOString() });
  return agree ? now.toISOString() : null;
}

// About 11 m: enough to tell office from elsewhere, not a pinpoint.
const round4 = (n) => Math.round(n * 1e4) / 1e4;

export function cleanLocation(loc) {
  if (!loc) return null;
  const lat = Number(loc.lat);
  const lng = Number(loc.lng);
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) return null;
  const accuracy = Number(loc.accuracy);
  return { lat: round4(lat), lng: round4(lng), accuracy: Number.isFinite(accuracy) ? Math.round(accuracy) : null };
}

/** Where the check-in happened, for either mode. */
function whereFor(mode, loc, rules) {
  if (mode === "office") return placeCheck(loc, rules);
  return { place: loc ? "home-shared" : "home" };
}

export async function checkIn(user, { mode, location, now = new Date() } = {}) {
  if (!WORK_MODES.some((m) => m.id === mode)) return { error: "Pick office or work from home." };
  const existing = await todayFor(user.id, now);
  if (existing?.checkInAt) return { error: "You're already checked in today.", record: existing };

  const rules = await getStaffRules();
  const at = now.toISOString();
  const consented = await getLocationConsent(user.id);
  const loc = consented ? cleanLocation(location) : null;
  const check = whereFor(mode, loc, rules);
  const record = await upsertBy(ATTENDANCE, "dayKey", dayKeyOf(user.id, istDateKey(now)), {
    userId: user.id,
    userName: user.name ?? user.email ?? null,
    date: istDateKey(now),
    mode,
    checkInAt: at,
    lastSeenAt: at,
    appMinutes: 0,
    place: check.place,
    meters: check.meters ?? null,
    accuracy: check.accuracy ?? loc?.accuracy ?? null,
    inLocation: loc,
    checkOutAt: null,
    outPlace: null,
    outLocation: null,
  });
  await emit("attendance.in", { mode, place: check.place }, { actorId: user.id, actorName: user.name ?? null }).catch(() => {});
  return { record };
}

export async function checkOut(user, { location, now = new Date() } = {}) {
  const existing = await todayFor(user.id, now);
  if (!existing?.checkInAt) return { error: "You haven't checked in today." };
  if (existing.checkOutAt) return { error: "You've already checked out today.", record: existing };
  const rules = await getStaffRules();
  const consented = await getLocationConsent(user.id);
  const loc = consented ? cleanLocation(location) : null;
  const out = whereFor(existing.mode, loc, rules);
  const record = await updateRecord(ATTENDANCE, existing.id, {
    checkOutAt: now.toISOString(),
    lastSeenAt: now.toISOString(),
    outPlace: out.place,
    outMeters: out.meters ?? null,
    outLocation: loc,
  });
  await emit("attendance.out", { mode: existing.mode }, { actorId: user.id, actorName: user.name ?? null }).catch(() => {});
  return { record };
}

/** The app is open and the person is checked in: count the minutes. */
export async function ping(user, { now = new Date() } = {}) {
  const existing = await todayFor(user.id, now);
  if (!existing?.checkInAt || existing.checkOutAt) return { record: existing };
  const last = new Date(existing.lastSeenAt ?? existing.checkInAt).getTime();
  const gap = (now.getTime() - last) / 60000;
  const add = gap > 0 && gap <= PING_GAP_MIN ? gap : 0;
  const record = await updateRecord(ATTENDANCE, existing.id, {
    lastSeenAt: now.toISOString(),
    appMinutes: Math.round(((existing.appMinutes ?? 0) + add) * 10) / 10,
  });
  return { record };
}

export async function getAttendance(id) {
  return getRecord(ATTENDANCE, id);
}
