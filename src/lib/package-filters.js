/**
 * Filters for the customised-trip listing: where, how long, budget and theme.
 * Pure, so the listing (a client component) and tests share them.
 */

/** Days a trip runs, from "4N / 5D", "5–7 days" or "6 Days". Null if unknown. */
export function durationDays(duration) {
  const s = String(duration ?? "");
  const d = s.match(/(\d+)\s*D\b/i) ?? s.match(/(\d+)\s*(?:–|-|to)?\s*\d*\s*days?/i);
  if (d) return Number(d[1]);
  const n = s.match(/(\d+)\s*N(?:ights?)?\b/i);
  return n ? Number(n[1]) + 1 : null;
}

export const DURATIONS = [
  { value: "short", label: "Up to 4 days", test: (d) => d != null && d <= 4 },
  { value: "week", label: "5 to 7 days", test: (d) => d != null && d >= 5 && d <= 7 },
  { value: "long", label: "8 days or more", test: (d) => d != null && d >= 8 },
];

export const BUDGETS = [
  { value: "under-15", label: "Under ₹15,000", test: (p) => p > 0 && p < 15000 },
  { value: "15-30", label: "₹15,000 to ₹30,000", test: (p) => p >= 15000 && p <= 30000 },
  { value: "over-30", label: "Over ₹30,000", test: (p) => p > 30000 },
];

/** The first place a trip names, for the "Where" filter: "Shimla · Manali" gives "Shimla". */
export function placeOf(pkg) {
  return String(pkg.state || pkg.destination || "").split(/[·,|/]/)[0].trim();
}

export function filterPackages(list, { where = "All", days = "All", budget = "All", theme = "All", tag = "All" } = {}) {
  const dur = DURATIONS.find((d) => d.value === days);
  const bud = BUDGETS.find((b) => b.value === budget);
  return list.filter(
    (p) =>
      (where === "All" || placeOf(p) === where) &&
      (!dur || dur.test(durationDays(p.duration))) &&
      (!bud || bud.test(Number(p.fromPrice) || 0)) &&
      (theme === "All" || p.theme === theme) &&
      (tag === "All" || (p.idealFor ?? []).includes(tag))
  );
}
