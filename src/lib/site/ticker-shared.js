/**
 * The live bookings ticker: lines built from real, paid bookings only.
 *
 * Nothing here invents a booking. The ticker stays hidden unless it is
 * switched on in Admin → Site settings AND at least `minBookings` real
 * bookings were made in the last `windowDays` days. Names are first names
 * only, and only when "showFirstNames" is on; otherwise it says "Someone".
 */

/** Turn booking rows into ticker lines, or null when the ticker should stay hidden. */
export function tickerLines(rows, ticker) {
  if (!ticker?.on) return null;
  const min = Math.max(1, Math.trunc(Number(ticker.minBookings)) || 1);
  if (!Array.isArray(rows) || rows.length < min) return null;
  return rows.slice(0, 8).map((b) => {
    const first = ticker.showFirstNames ? String(b.name ?? "").trim().split(/\s+/)[0] : "";
    const who = first && /^[\p{L}'-]{2,20}$/u.test(first) ? first : "Someone";
    const from = pickupCity(b.pickup);
    const people = Number(b.travellers) > 1 ? ` for ${b.travellers}` : "";
    return { text: `${who}${from ? ` from ${from}` : ""} booked ${b.tripTitle}${people}`, at: new Date(b.createdAt).toISOString(), slug: b.tripSlug ?? null };
  });
}

/** A pickup label like "Delhi (Majnu ka Tilla)" becomes "Delhi". Unknown shapes give nothing. */
export function pickupCity(pickup) {
  const label = String(pickup ?? "").split(/[(,·–-]/)[0].trim();
  return /^[\p{L} ]{2,24}$/u.test(label) ? label : "";
}

/** "just now", "12 min ago", "3 hours ago", "2 days ago". */
export function agoLabel(iso, now = Date.now()) {
  const mins = Math.max(0, Math.round((now - new Date(iso).getTime()) / 60000));
  if (mins < 2) return "just now";
  if (mins < 60) return `${mins} min ago`;
  const hours = Math.round(mins / 60);
  if (hours < 24) return `${hours} hour${hours === 1 ? "" : "s"} ago`;
  const days = Math.round(hours / 24);
  return `${days} day${days === 1 ? "" : "s"} ago`;
}
