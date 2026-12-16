/**
 * How the traveller site slices group trips: the "vibes" a person taps
 * (weekend, under a budget, filling fast, abroad, a theme) and the months
 * that have a date open. Pure, so the listing, the home page and the tests
 * agree on what each chip means.
 */

const DAY = 86_400_000;

/** Dates someone can book today, soonest first. */
export function openDepartures(tour) {
  return (tour.departures ?? [])
    .filter((d) => d.bookable ?? d.seatsLeft > 0)
    .slice()
    .sort((a, b) => String(a.start).localeCompare(String(b.start)));
}

/** Trip length in days, from its first date (inclusive of both ends). */
export function tripDays(tour) {
  const d = (tour.departures ?? [])[0];
  if (d?.start && d?.end) {
    return Math.round((Date.parse(`${d.end}T00:00:00Z`) - Date.parse(`${d.start}T00:00:00Z`)) / DAY) + 1;
  }
  const match = String(tour.duration ?? "").match(/(\d+)\s*D/i);
  return match ? Number(match[1]) : null;
}

/** Lowest price among the open dates, or the trip's listed price. */
export function fromPrice(tour) {
  const prices = openDepartures(tour).map((d) => d.price).filter((p) => Number.isFinite(p) && p > 0);
  return prices.length ? Math.min(...prices) : tour.price;
}

/** Fewest seats left on any open date. */
export function fewestSeats(tour) {
  const seats = openDepartures(tour).map((d) => d.seatsLeft).filter(Number.isFinite);
  return seats.length ? Math.min(...seats) : 0;
}

// Settings, not facts: where a "weekend" ends, what "budget" means and when a
// date counts as filling fast. Named here so the chips and tests share them.
export const WEEKEND_MAX_DAYS = 4;
export const BUDGET_MAX = 15000;
export const FILLING_FAST_SEATS = 5;

export const VIBES = [
  { key: "all", label: "All trips", match: () => true },
  { key: "weekend", label: "Weekend escapes", match: (t) => (tripDays(t) ?? 99) <= WEEKEND_MAX_DAYS },
  { key: "budget", label: `Under ₹${(BUDGET_MAX / 1000).toFixed(0)}k`, match: (t) => fromPrice(t) <= BUDGET_MAX },
  { key: "filling", label: "Filling fast", match: (t) => { const s = fewestSeats(t); return s > 0 && s <= FILLING_FAST_SEATS; } },
  { key: "mountains", label: "Mountains", match: (t) => t.theme === "Mountains" },
  { key: "beach", label: "Beaches", match: (t) => t.theme === "Beach" },
  { key: "culture", label: "Culture", match: (t) => t.theme === "Culture" },
  { key: "abroad", label: "Abroad", match: (t) => t.region === "International" },
];

/** The vibe chips worth showing for these trips: never one that finds nothing. */
export function vibesFor(tours) {
  return VIBES.map((v) => ({ ...v, count: tours.filter((t) => openDepartures(t).length && v.match(t)).length }))
    .filter((v) => v.key === "all" || v.count > 0);
}

export function byVibe(tours, key) {
  const vibe = VIBES.find((v) => v.key === key) ?? VIBES[0];
  return tours.filter((t) => vibe.match(t));
}

/** "2027-01" style keys for every month with an open date, in order. */
export function openMonths(tours) {
  const keys = new Set();
  for (const t of tours) for (const d of openDepartures(t)) keys.add(String(d.start).slice(0, 7));
  return [...keys].sort();
}

export function inMonth(tour, month) {
  return !month || openDepartures(tour).some((d) => String(d.start).startsWith(month));
}

/** "Jan" for "2027-01"; adds the year when it isn't this year's. */
export function monthLabel(key, today = new Date()) {
  const date = new Date(`${key}-01T00:00:00Z`);
  const month = date.toLocaleDateString("en-IN", { month: "short", timeZone: "UTC" });
  return date.getUTCFullYear() === today.getUTCFullYear() ? month : `${month} ’${String(date.getUTCFullYear()).slice(2)}`;
}

/** "21 Dec" for a date string. */
export function shortDay(iso) {
  return new Date(`${String(iso).slice(0, 10)}T00:00:00Z`).toLocaleDateString("en-IN", { day: "numeric", month: "short", timeZone: "UTC" });
}

/** Rupees with Indian grouping: ₹28,500. */
export const rupees = (n) => `₹${Math.round(n).toLocaleString("en-IN")}`;
