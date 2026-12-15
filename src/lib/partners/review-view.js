import {
  SHARING_KINDS,
  balanceDueOn,
  formatRupees,
  lowestPrice,
  minBookingAmount,
  offerFromDeparture,
  policyById,
} from "@/lib/partners/offers-shared";
import { formatCommission } from "@/lib/partners/agents-shared";

/**
 * How a departure offer reads on screen, for the agent's departure list and
 * the staff review queue. Pure, so both sides and the tests share it.
 */

const DAY = 86_400_000;

/** "19 Dec" or "19 Dec 2027" when it isn't this year. */
export function dayMonth(iso, { thisYear = new Date().getUTCFullYear() } = {}) {
  if (!iso) return "";
  const date = new Date(`${String(iso).slice(0, 10)}T00:00:00Z`);
  if (Number.isNaN(date.getTime())) return String(iso);
  const opts = { day: "numeric", month: "short", timeZone: "UTC" };
  if (date.getUTCFullYear() !== thisYear) opts.year = "numeric";
  return date.toLocaleDateString("en-IN", opts);
}

/** "19–24 Dec · 6 days" */
export function dateRange(start, end) {
  if (!start) return "";
  const days = end ? Math.round((Date.parse(`${end}T00:00:00Z`) - Date.parse(`${start}T00:00:00Z`)) / DAY) + 1 : null;
  const sameMonth = end && start.slice(0, 7) === end.slice(0, 7);
  const from = sameMonth ? String(Number(start.slice(8, 10))) : dayMonth(start);
  const range = end ? `${from} – ${dayMonth(end)}` : dayMonth(start);
  return days ? `${range} · ${days} ${days === 1 ? "day" : "days"}` : range;
}

/** "Quad ₹8,999 · Triple ₹9,499" */
export function priceLine(prices) {
  return SHARING_KINDS.filter((k) => prices?.[k.id] != null)
    .map((k) => `${k.short} ${formatRupees(prices[k.id])}`)
    .join(" · ");
}

/** The traveller's view of an offer in one line. */
export function travellerLine(offer) {
  const from = lowestPrice(offer?.prices);
  const policy = policyById(offer?.policy);
  const due = balanceDueOn(offer?.start, offer?.policy);
  const parts = [];
  if (from != null) parts.push(`From ${formatRupees(from)}`);
  if (offer?.bookingAmount) parts.push(`book with ${formatRupees(offer.bookingAmount)}`);
  if (due) parts.push(`balance by ${dayMonth(due)}`);
  if (policy) parts.push(`${policy.label} policy`);
  return parts.join(", ");
}

const show = {
  rupees: (v) => (v == null ? "None" : formatRupees(v)),
  count: (v) => (v == null ? "None" : String(v)),
};

/**
 * The rows staff compare on a change: what is live now against what the
 * agent asks for. A new date has no "now". `changed` marks what review is for.
 */
export function changeRows(change) {
  const next = change.proposed ?? {};
  const live = change.live ? offerFromDeparture(change.live) : change.previous ?? null;
  const rows = [
    ["Dates", (o) => dateRange(o.start, o.end), true],
    ...SHARING_KINDS.map((k) => [`${k.short} sharing`, (o) => show.rupees(o.prices?.[k.id] ?? null), true]),
    ["Booking amount", (o) => show.rupees(o.bookingAmount), true],
    ["Policy", (o) => policyById(o.policy)?.label ?? "None", true],
    ["Places", (o) => show.count(o.capacity), false],
    ["For YaadiGo", (o) => show.count(o.yaadigoSeats), false],
    ["Minimum group", (o) => (o.minToRun ? String(o.minToRun) : "None"), false],
    ["Bookings close", (o) => (o.cutoffDays ? `${o.cutoffDays} days before` : "None"), false],
  ];
  return rows
    .map(([label, read, reviewed]) => {
      const proposed = read(next);
      const now = live ? read(live) : null;
      return { label, now, proposed, reviewed, changed: live ? now !== proposed : reviewed };
    })
    .filter((row) => !(row.proposed === "None" && (row.now == null || row.now === "None")));
}

/**
 * Plain checks a reviewer would otherwise do in their head. Each is a short
 * sentence with a tone: good, or warn when it needs a look.
 */
export function reviewChecks(change, { now = Date.now() } = {}) {
  const offer = change.proposed ?? {};
  const checks = [];
  const least = minBookingAmount(offer.prices, change);
  if (least != null && offer.bookingAmount != null) {
    checks.push(
      offer.bookingAmount >= least
        ? { tone: "good", text: `Booking amount covers YaadiGo's ${formatCommission(change)} fee` }
        : { tone: "warn", text: `Booking amount is under the ${formatRupees(least)} minimum` }
    );
  }
  const live = change.live ? offerFromDeparture(change.live) : change.previous;
  const before = lowestPrice(live?.prices);
  const after = lowestPrice(offer.prices);
  if (before && after && before !== after) {
    const move = Math.round(((after - before) / before) * 100);
    checks.push({ tone: Math.abs(move) >= 20 ? "warn" : "good", text: `Lowest price ${move > 0 ? "up" : "down"} ${Math.abs(move)}%` });
  }
  if (change.live) {
    const sold = (change.live.booked ?? 0) + (change.live.held ?? 0);
    if (sold > 0) checks.push({ tone: "good", text: `${sold} already booked keep their old price and policy` });
  }
  const days = offer.start ? Math.round((Date.parse(`${offer.start}T00:00:00Z`) - now) / DAY) : null;
  if (days != null && days < 21) checks.push({ tone: "warn", text: `Starts in ${days} days, little time to sell` });
  return checks;
}
