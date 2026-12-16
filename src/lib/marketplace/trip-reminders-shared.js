/**
 * Which marketplace reminders are due today. Pure, so the timing rules are
 * tested without a database. Days are settings, not facts:
 * YAADIGO_TRIP_REMINDER_DAYS (default 3) before the start, and
 * YAADIGO_REVIEW_ASK_DAYS (default 1) after the end.
 */

const DAY = 86_400_000;
const int = (v, d) => (Number.isInteger(Number(v)) && String(v ?? "").trim() !== "" ? Number(v) : d);

export function tripReminderSettings(env = {}) {
  return {
    beforeDays: int(env.YAADIGO_TRIP_REMINDER_DAYS, 3),
    reviewAfterDays: int(env.YAADIGO_REVIEW_ASK_DAYS, 1),
  };
}

const dayOf = (iso) => (iso ? Date.parse(String(iso).slice(0, 10) + "T00:00:00Z") : NaN);
const LIVE = new Set(["confirmed", "part-paid", "paid", "in-progress", "completed"]);

/**
 * `entries`: [{ agent, tripSlug, tripTitle, departure: {id, start, end}, statement }]
 * `sent`: Set of "<type>:<bookingId>" or "payout.due:<key>" already done.
 * Each reminder is sent once, inside its window, never late by more than
 * two days (a cron that was off for a week doesn't greet people mid-trip).
 */
export function remindersDue({ entries, today, settings, sent = new Set() }) {
  const t = dayOf(today);
  const out = [];
  for (const e of entries) {
    const start = dayOf(e.departure.start);
    const end = dayOf(e.departure.end ?? e.departure.start);
    for (const r of e.statement.rows) {
      if (!LIVE.has(r.status)) continue;
      const before = (start - t) / DAY;
      if (before <= settings.beforeDays && before >= 0 && !sent.has(`trip.upcoming:${r.id}`)) {
        out.push({ type: "trip.upcoming", row: r, entry: e });
      }
      const after = (t - end) / DAY;
      if (settings.reviewAfterDays > 0 && after >= settings.reviewAfterDays && after <= settings.reviewAfterDays + 2 && !sent.has(`trip.review_ask:${r.id}`)) {
        out.push({ type: "trip.review_ask", row: r, entry: e });
      }
    }
    for (const tr of e.statement.tranches) {
      const key = `${e.agent?.id}:${e.tripSlug}:${e.departure.id}:${tr.kind}:${tr.dueOn}`;
      if (tr.due && tr.owed > 0 && !sent.has(`payout.due:${key}`)) out.push({ type: "payout.due", tranche: tr, entry: e, key });
    }
  }
  return out;
}
