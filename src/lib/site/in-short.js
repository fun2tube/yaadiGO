/**
 * The plain answer at the top of a trip page: what it costs, how long it is,
 * where it starts, when to go. Built only from the trip's own stored facts, so
 * it can never disagree with the rest of the page. A fact that is not stored
 * is left out, not guessed.
 */

const rupees = (n) => `₹${Math.round(n).toLocaleString("en-IN")}`;

/** "6N / 7D" → "7 days and 6 nights"; "5–7 days" stays. */
export function plainDuration(duration) {
  const nd = /^(\d+)\s*N\s*\/\s*(\d+)\s*D$/i.exec(String(duration ?? "").trim());
  if (!nd) return String(duration ?? "").trim();
  const [nights, days] = [Number(nd[1]), Number(nd[2])];
  return `${days} ${days === 1 ? "day" : "days"} and ${nights} ${nights === 1 ? "night" : "nights"}`;
}

/** A partner trip keeps its start and end as "Starts from X and ends in Y." */
export function startAndEnd(knowBefore = []) {
  const line = knowBefore.find((l) => /^Starts from .+ and ends in .+\.$/.test(l));
  const [, start, end] = /^Starts from (.+) and ends in (.+)\.$/.exec(line ?? "") ?? [];
  return start ? { start, end } : null;
}

export function customisedFacts(pkg) {
  const route = startAndEnd(pkg.knowBefore);
  return [
    pkg.fromPrice ? { label: "Price", value: `From ${rupees(pkg.fromPrice)} per person` } : null,
    pkg.duration ? { label: "Length", value: plainDuration(pkg.duration) } : null,
    route ? { label: route.start === route.end ? "Starts and ends in" : "Route", value: route.start === route.end ? route.start : `${route.start} to ${route.end}` } : null,
    pkg.bestTime ? { label: "Best time", value: pkg.bestTime } : null,
  ].filter(Boolean);
}

/** "Winter Spiti from Delhi, 7 Days" → "Winter Spiti from Delhi": the length follows in the sentence. */
const nameOf = (title) => String(title).replace(/,\s*\d+ Days?(\s+(from|starting in)\s+[\w ]+)?$/i, "");

export function customisedAnswer(pkg) {
  const route = startAndEnd(pkg.knowBefore);
  let first = `${nameOf(pkg.title)} takes ${plainDuration(pkg.duration)}`;
  if (route) first += route.start === route.end ? ` and starts and ends in ${route.start}` : `, from ${route.start} to ${route.end}`;
  const parts = [first];
  if (pkg.fromPrice) parts.push(`It costs from ${rupees(pkg.fromPrice)} per person. The final price depends on your dates, hotels and group size`);
  if (pkg.bestTime) parts.push(`Best time to go: ${lowerFirst(pkg.bestTime)}`);
  return `${parts.join(". ")}.`;
}

const MONTH = /^(January|February|March|April|May|June|July|August|September|October|November|December|Rohtang)\b/;
function lowerFirst(text) {
  const t = String(text).replace(/\.$/, "");
  return MONTH.test(t) ? t : t.charAt(0).toLowerCase() + t.slice(1);
}

const cityList = (pickups = []) => pickups.map((p) => p.city).filter(Boolean);
const joined = (list) => (list.length < 2 ? list.join("") : `${list.slice(0, -1).join(", ")} or ${list.at(-1)}`);

export function groupFacts(tour) {
  const cities = cityList(tour.pickups);
  return [
    tour.price ? { label: "Price", value: `From ${rupees(tour.price)} per person` } : null,
    tour.duration ? { label: "Length", value: plainDuration(tour.duration) } : null,
    cities.length ? { label: "Join from", value: joined(cities) } : null,
    tour.advanceAmount ? { label: "Booking amount", value: `${rupees(tour.advanceAmount)} per person` } : null,
    tour.departureCount ? { label: "Next date", value: tour.nextDeparture } : null,
    tour.groupSize ? { label: "Group size", value: tour.groupSize } : null,
  ].filter(Boolean);
}

export function groupAnswer(tour) {
  const cities = cityList(tour.pickups);
  const parts = [`${tour.title} is a group trip on fixed dates. It takes ${plainDuration(tour.duration)}${cities.length ? `, and you can join from ${joined(cities)}` : ""}`];
  if (tour.price) parts.push(`It costs from ${rupees(tour.price)} per person${tour.advanceAmount ? `, with ${rupees(tour.advanceAmount)} to hold your place` : ""}`);
  if (tour.departureCount) parts.push(`The next open date is ${tour.nextDeparture}${tour.departureCount > 1 ? `, with ${tour.departureCount} dates open in all` : ""}`);
  return `${parts.join(". ")}.`;
}

/** A search description: the facts first, then the trip's own line, cut at a whole word. */
export function searchDescription(facts, note, max = 158) {
  const text = `${facts} ${note ?? ""}`.replace(/\s+/g, " ").trim();
  if (text.length <= max) return text;
  const cut = text.slice(0, max - 1);
  return `${cut.slice(0, cut.lastIndexOf(" ")).replace(/[,.;:]$/, "")}…`;
}
