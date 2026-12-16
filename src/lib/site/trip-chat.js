/**
 * The trip chat's brain: plain functions, no AI call, no network.
 *
 * Someone types "goa in jan for 4 under 15k". This reads the place, month,
 * group size, budget and trip length out of it, matches live departures, and
 * when nothing fits, walks them through the few details a travel expert needs
 * to plan a custom trip, which becomes a lead in admin.
 *
 * It answers instantly and costs nothing per message, which matters on a page
 * every ad and reel lands on. The Yaadi assistant (lib/concierge) is still
 * there for open questions; the chat offers it rather than guessing.
 */

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const MONTH_RE = /\b(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t|tember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\b/;

const THEMES = [
  { theme: "Mountains", re: /\b(mountains?|hills?|himalaya[ns]?|snow|trek(?:king)?|valley)\b/ },
  { theme: "Beach", re: /\b(beach(?:es)?|sea|island|islands|coast)\b/ },
  { theme: "Culture", re: /\b(culture|heritage|forts?|palaces?|history)\b/ },
  { theme: "Relaxation", re: /\b(relax(?:ing)?|chill|backwaters?|slow)\b/ },
];

const NUMBER_WORDS = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10 };

function num(word) {
  return NUMBER_WORDS[word] ?? Number(word);
}

/** "2027-01" for a month name, picking the next time that month comes round. */
function monthKey(name, today) {
  const index = MONTHS.indexOf(name.slice(0, 3));
  const year = index < today.getMonth() ? today.getFullYear() + 1 : today.getFullYear();
  return `${year}-${String(index + 1).padStart(2, "0")}`;
}

/**
 * Words that name each place, built once from the catalogue: every stop in a
 * trip's route ("Srinagar · Gulmarg · Pahalgam") and the first word of its
 * name ("Kashmir"). Custom-trip destinations go in too, so "Maldives" is known
 * even though no group trip goes there.
 */
export function placeIndex(trips = [], destinations = []) {
  const index = [];
  const add = (word, entry) => {
    const w = word.toLowerCase().replace(/[^a-z ]/g, "").trim();
    if (w.length >= 3) index.push({ word: w, ...entry });
  };
  for (const t of trips) {
    const entry = { kind: "trip", slug: t.slug, label: t.title.split(" ")[0] };
    String(t.destination || "")
      .split(/[·,/]/)
      .forEach((part) => add(part, entry));
    add(t.title.split(" ")[0], entry);
  }
  for (const d of destinations) {
    const entry = { kind: "custom", slug: d.slug, label: d.name.split(" ")[0] };
    add(d.name.split(" ")[0], entry);
    String(d.destination || "")
      .split(/[·,/]/)
      .forEach((part) => add(part, entry));
  }
  return index;
}

/** Everything one message says about the trip they want. Missing = null. */
export function parseAsk(text, { today = new Date(), places = [] } = {}) {
  const raw = ` ${String(text || "").toLowerCase()} `;
  const ask = { place: null, placeSlugs: [], customSlug: null, month: null, people: null, budget: null, days: null, theme: null, weekend: false };

  // Place: a known word first, longest first so "north goa" beats "goa".
  const known = [...places].sort((a, b) => b.word.length - a.word.length);
  for (const p of known) {
    if (new RegExp(`\\b${p.word}\\b`).test(raw)) {
      if (!ask.place) ask.place = p.label;
      if (p.kind === "trip" && !ask.placeSlugs.includes(p.slug)) ask.placeSlugs.push(p.slug);
      if (p.kind === "custom" && !ask.customSlug) ask.customSlug = p.slug;
    }
  }
  if (!ask.place) {
    // Somewhere we don't list: "trip to bali", "going to meghalaya".
    const m = raw.match(/\b(?:to|visit|visiting|explore)\s+([a-z]{3,}(?:\s[a-z]{3,})?)/);
    if (m && !MONTH_RE.test(m[1]) && !/\b(the|go|book|plan|travel|somewhere|anywhere)\b/.test(m[1])) {
      ask.place = m[1].replace(/\b\w/g, (c) => c.toUpperCase());
    }
  }

  const month = raw.match(MONTH_RE);
  if (month) ask.month = monthKey(month[1], today);
  else if (/\bnext month\b/.test(raw)) {
    const d = new Date(today.getFullYear(), today.getMonth() + 1, 1);
    ask.month = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
  } else if (/\bthis month\b/.test(raw)) {
    ask.month = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}`;
  }

  const people =
    raw.match(/\b(\d{1,2}|one|two|three|four|five|six|seven|eight|nine|ten)\s*(?:people|persons?|pax|adults?|friends|of us|travell?ers|members|guys|girls)\b/) ||
    raw.match(/\b(?:we are|we're|group of|family of)\s*(\d{1,2}|two|three|four|five|six|seven|eight|nine|ten)\b/);
  const forN = raw.match(/\bfor\s+(\d{1,2})\b(?!\s*(?:days?|nights?|d\b|n\b|k\b))/);
  if (people) ask.people = num(people[1]);
  else if (forN) ask.people = Number(forN[1]);
  else if (/\b(couple|honeymoon|me and my (?:wife|husband|partner|gf|bf))\b/.test(raw)) ask.people = 2;
  else if (/\b(solo|alone|just me)\b/.test(raw)) ask.people = 1;

  const lakh = raw.match(/(\d+(?:\.\d+)?)\s*(?:lakh|lac)\b/);
  const k = raw.match(/(?:₹|rs\.?|inr)?\s*(\d{1,3}(?:\.\d)?)\s*k\b/);
  const rupees = raw.match(/(?:₹|rs\.?|inr|under|below|budget|within|max)\s*(\d{1,3}(?:,\d{2,3})+|\d{4,6})\b/);
  if (lakh) ask.budget = Math.round(Number(lakh[1]) * 100000);
  else if (k) ask.budget = Math.round(Number(k[1]) * 1000);
  else if (rupees) ask.budget = Number(rupees[1].replace(/,/g, ""));

  const days = raw.match(/\b(\d{1,2})\s*(days?|d|nights?|n)\b/);
  if (days) ask.days = Number(days[1]) + (/^n/.test(days[2]) ? 1 : 0);
  if (/\bweekend\b/.test(raw)) ask.weekend = true;

  for (const t of THEMES) {
    if (t.re.test(raw)) {
      ask.theme = t.theme;
      break;
    }
  }
  return ask;
}

/** What the visitor has said so far, newest words winning. */
export function mergeAsk(prev, next) {
  const out = { ...prev };
  for (const [key, value] of Object.entries(next)) {
    if (key === "placeSlugs") {
      if (value.length) out.placeSlugs = value;
    } else if (value !== null && value !== false && value !== undefined) out[key] = value;
  }
  return out;
}

export function hasAnything(ask) {
  return Boolean(ask.place || ask.placeSlugs?.length || ask.month || ask.budget || ask.days || ask.theme || ask.weekend);
}

function tripDays(trip) {
  const m = String(trip.duration || "").match(/(\d+)\s*D/i);
  return m ? Number(m[1]) : null;
}

/**
 * Live departures that fit. A named place is a hard filter: someone who asked
 * for Goa doesn't want Kashmir because it was cheaper. Month, budget, length
 * and seats needed narrow further. Best first: soonest date, then price.
 */
export function matchTrips(trips, ask, { weekendMaxDays = 4 } = {}) {
  const results = [];
  for (const trip of trips) {
    if (ask.placeSlugs?.length && !ask.placeSlugs.includes(trip.slug)) continue;
    if (!ask.placeSlugs?.length && ask.place) continue; // a place we don't run
    if (ask.theme && !ask.placeSlugs?.length && trip.theme !== ask.theme) continue;
    const days = tripDays(trip);
    if (ask.weekend && days && days > weekendMaxDays) continue;
    if (ask.days && days && Math.abs(days - ask.days) > 2) continue;

    const departures = (trip.departures || []).filter(
      (d) =>
        (!ask.month || d.start.startsWith(ask.month)) &&
        (!ask.budget || d.price <= ask.budget) &&
        (!ask.people || d.seatsLeft >= ask.people)
    );
    if (departures.length) results.push({ trip, departures });
  }
  return results.sort(
    (a, b) => a.departures[0].start.localeCompare(b.departures[0].start) || a.departures[0].price - b.departures[0].price
  );
}

/** "Goa · Jan · 4 people · under ₹15,000" — what we understood, said back. */
export function describeAsk(ask) {
  const parts = [];
  if (ask.place) parts.push(ask.place);
  else if (ask.theme) parts.push(ask.theme.toLowerCase());
  if (ask.weekend) parts.push("weekend");
  if (ask.days) parts.push(`${ask.days} days`);
  if (ask.month) {
    const [y, m] = ask.month.split("-").map(Number);
    parts.push(new Date(y, m - 1, 1).toLocaleString("en-IN", { month: "short", year: "numeric" }));
  }
  if (ask.people) parts.push(ask.people === 1 ? "just you" : `${ask.people} people`);
  if (ask.budget) parts.push(`under ₹${ask.budget.toLocaleString("en-IN")}`);
  return parts.join(" · ");
}

/**
 * The custom-trip questions, in order. Each is asked only if the chat doesn't
 * already know the answer, so someone who said "kashmir in may for 4" goes
 * straight to name and phone.
 */
export const LEAD_STEPS = [
  { key: "place", ask: "Where do you want to go?", chips: ["Kashmir", "Bali", "Meghalaya", "Not sure yet"] },
  { key: "month", ask: "Roughly when?", chips: ["This month", "Next month", "Not fixed"] },
  { key: "people", ask: "How many of you?", chips: ["Just me", "2", "4", "6+"] },
  { key: "budget", ask: "Budget per person, roughly?", chips: ["Under ₹15k", "₹15–30k", "₹30–60k", "Skip"] },
  { key: "name", ask: "What should the expert call you?", chips: [] },
  { key: "phone", ask: "And your phone number? The expert calls or WhatsApps from here.", chips: [] },
];

export function nextLeadStep(lead) {
  return LEAD_STEPS.find((s) => lead[s.key] === undefined || lead[s.key] === null || lead[s.key] === "") ?? null;
}

/** Read one answer to a lead question. Returns the value, or null if unusable. */
export function readLeadAnswer(key, text, { today = new Date(), places = [] } = {}) {
  const t = String(text || "").trim();
  if (!t) return null;
  const lower = t.toLowerCase();
  if (key === "place") return /not sure/.test(lower) ? "Open to ideas" : t.slice(0, 80);
  if (key === "month") {
    if (/not fixed|flexible|any/.test(lower)) return "Flexible";
    const ask = parseAsk(t, { today, places });
    return ask.month ? describeAsk({ month: ask.month }) : t.slice(0, 60);
  }
  if (key === "people") {
    if (/just me|solo|alone/.test(lower)) return 1;
    const n = lower.match(/\d{1,2}/);
    return n ? Math.min(Number(n[0]), 60) : NUMBER_WORDS[lower] ?? null;
  }
  if (key === "budget") return /skip|not sure|no idea/.test(lower) ? "Not said" : t.slice(0, 40);
  if (key === "name") return t.length >= 2 ? t.slice(0, 60) : null;
  if (key === "phone") {
    const digits = t.replace(/[^\d+]/g, "");
    return digits.replace(/\D/g, "").length >= 10 ? digits.slice(0, 16) : null;
  }
  return t;
}

/** The lead seeded from what they already said before nothing matched. */
export function leadFromAsk(ask) {
  return {
    place: ask.place || null,
    month: ask.month ? describeAsk({ month: ask.month }) : null,
    people: ask.people || null,
    budget: ask.budget ? `under ₹${ask.budget.toLocaleString("en-IN")}` : null,
    name: null,
    phone: null,
  };
}
