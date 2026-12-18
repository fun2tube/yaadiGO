/**
 * The Trip Captain: the person who travels with the group and looks after it.
 *
 * Set once per trip in the trip editor (name, a line about them, a photo),
 * and optionally per date when a different captain runs that batch. An
 * agent sets their own captain per departure. Pure and browser-safe.
 */

/** Only our own files or an https address: never javascript:, data: or http:. */
export function safePhotoUrl(url) {
  const u = String(url ?? "").trim();
  if (!u) return null;
  if (u.startsWith("/") && !u.startsWith("//")) return u;
  try {
    return new URL(u).protocol === "https:" ? u : null;
  } catch {
    return null;
  }
}

const clean = (v, max) => String(v ?? "").replace(/\s+/g, " ").trim().slice(0, max);

/** The captain for a departure: its own, else the trip's, else null. */
export function captainFor(tour, departure) {
  const d = departure ?? {};
  const own = clean(d.captainName, 60);
  if (own) {
    return { name: own, about: clean(d.captainAbout, 200), photoUrl: safePhotoUrl(d.captainPhotoUrl) };
  }
  const c = tour?.captain ?? {};
  const name = clean(c.name, 60);
  if (!name) return null;
  return { name, about: clean(c.about, 200), photoUrl: safePhotoUrl(c.photoUrl) };
}

/** "Riya Sharma" → "RS", for the icon when there's no photo. */
export function initialsOf(name) {
  const parts = clean(name, 60).split(" ").filter(Boolean);
  return ((parts[0]?.[0] ?? "") + (parts.length > 1 ? parts[parts.length - 1][0] : "")).toUpperCase() || "?";
}
