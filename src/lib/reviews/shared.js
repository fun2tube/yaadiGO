/**
 * Traveller reviews. Real only: a review can be written only from the ticket
 * of a paid booking whose trip has ended, one per booking, and nothing shows
 * until someone approves it in Admin → Reviews. None are seeded.
 */

export const REVIEW_STATUSES = ["pending", "approved", "hidden"];

/** "Riya Sharma" → "Riya S." — never the full name or phone on the site. */
export function publicName(name) {
  const parts = String(name ?? "").trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return "A traveller";
  const first = parts[0].slice(0, 20);
  const last = parts.length > 1 ? ` ${parts[parts.length - 1][0].toUpperCase()}.` : "";
  return `${first}${last}`;
}

/** Validate what a traveller sends. Returns { review } or { error }. */
export function cleanReview(input = {}) {
  const rating = Math.trunc(Number(input.rating));
  if (!(rating >= 1 && rating <= 5)) return { error: "Pick 1 to 5 stars." };
  const text = String(input.text ?? "").replace(/\s+/g, " ").trim();
  if (text.length < 10) return { error: "Write a line or two about the trip." };
  if (text.length > 1200) return { error: "Keep it under 1,200 characters." };
  if (/https?:\/\/|www\./i.test(text)) return { error: "Leave links out, please." };
  return { review: { rating, text } };
}

/** Whether the trip on this ticket has ended, so it can be reviewed. */
export function tripEnded(departure, now = Date.now()) {
  if (!departure?.end) return false;
  const today = new Date(now + 330 * 60000).toISOString().slice(0, 10);
  return departure.end < today;
}

/** Average and count of approved reviews, or null with none. */
export function ratingSummary(reviews) {
  const list = (reviews ?? []).filter((r) => r.status === "approved");
  if (!list.length) return null;
  const avg = list.reduce((n, r) => n + r.rating, 0) / list.length;
  return { average: Math.round(avg * 10) / 10, count: list.length };
}
