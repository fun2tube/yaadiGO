/**
 * A published trip as the start of a quotation: its days, its photos, what is
 * included, and its price as a first figure.
 *
 * Pankaj, 25 Dec 2026: "we already have relevant trips and images published in
 * our website. so cant we use the same images auto fetch and itinerary".
 *
 * Everything here COPIES. Staff change the copy for one customer; the trip on
 * the website never moves, and a later edit there never reaches a quotation.
 *
 * Nothing is made up. A day the website has not written is reported as
 * missing, and a photo goes on a day only when its own title names that place.
 *
 * Browser-safe: no server-only imports.
 */

/** "2–3" covers two days; "4" covers one. Falls back to the row's position. */
export function dayRange(value, fallback = 1) {
  const text = String(value ?? "").trim();
  const span = text.match(/(\d+)\s*(?:-|–|—|to|&|and)\s*(\d+)/i);
  if (span && Number(span[2]) >= Number(span[1])) return [Number(span[1]), Number(span[2])];
  const one = text.match(/\d+/);
  return one && Number(one[0]) > 0 ? [Number(one[0]), Number(one[0])] : [fallback, fallback];
}

export const dayLabel = (day) => (Number(day?.to) > Number(day?.day) ? `${day.day}–${day.to}` : `${day?.day}`);
export const lastDay = (days) => Math.max(0, ...(days ?? []).map((d) => Math.max(Number(d.day) || 0, Number(d.to) || 0)));

/** Days of `total` that no row covers. */
export function uncovered(days, total) {
  const covered = new Set();
  for (const d of days ?? []) for (let i = Number(d.day); i <= Math.max(Number(d.day), Number(d.to) || 0); i++) covered.add(i);
  return Array.from({ length: Math.min(60, Number(total) || 0) }, (_, i) => i + 1).filter((n) => !covered.has(n));
}

const flat = (text) =>
  String(text ?? "")
    .toLowerCase()
    .replace(/^\s*day\s*\d+\s*[:.–-]?\s*/, "")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();

/** "Day 2: Activity" is a slot nobody filled in, not a plan. */
function unwritten(row) {
  const title = flat(row?.title);
  const detail = flat(row?.detail ?? row?.summary);
  return (!detail || detail === title) && (!title || /^(arrival|departure|(new )?activit(y|ies)|sightseeing|leisure|to be (decided|confirmed|announced)|tba|tbd)$/.test(title));
}

/** The trip's days in the quotation's shape, without the unwritten ones. */
export function planDays(trip) {
  const rows = (trip?.itinerary ?? trip?.outline ?? []).filter(Boolean);
  // "Departure" says enough as the last day of a written plan, and nothing at
  // all in a trip where every day is only a word.
  const written = rows.some((row) => !unwritten(row));
  return rows
    .map((row, i) => ({ row, range: dayRange(row.day, i + 1) }))
    .filter(({ row }) => !unwritten(row) || (written && /^(arrival|departure)$/.test(flat(row.title))))
    .map(({ row, range: [day, to] }) => ({
      day,
      ...(to > day ? { to } : {}),
      title: String(row.title || `Day ${day}`).slice(0, 160),
      summary: String(row.detail ?? row.summary ?? "").slice(0, 1500) || null,
      imageId: row.imageId ?? null,
      imageUrl: row.imageUrl ?? null,
    }));
}

/** "6N / 7D" and "7 days" are a length; "6–8 days" is not one yet. */
export function exactDays(duration) {
  const text = String(duration ?? "");
  const d = text.match(/(\d+)\s*D(?![a-z])/) ?? text.match(/^\s*(\d+)\s*days?\s*$/i);
  return d ? Number(d[1]) : null;
}

// Words that appear in a place's name without saying which place it is.
const GENERIC = new Set(
  ("the and for with from trip trips tour tours days nights day night local sightseeing arrival departure optional north south east west coast coasts city island islands " +
    "beach beaches lake valley hill hills fort palace temple tea estate estates museum park national reserve bridge falls backwaters houseboat road roads view point " +
    "family couple group honeymoon weekend escape classic adventure india indian himalaya himalayas mountain mountains custom customised customized package proposal").split(" ")
);

/** The names that say where a trip or an enquiry goes. */
export function placeWords(...texts) {
  const words = texts
    .flat()
    .flatMap((t) => String(t ?? "").toLowerCase().normalize("NFKD").replace(/\p{M}/gu, "").split(/[^\p{L}\p{N}]+/u))
    .filter((w) => w.length > 2 && !/^\d/.test(w) && !GENERIC.has(w));
  return [...new Set(words)];
}

const asPhoto = (item) => ({ id: item.builtin === false || item.storagePath ? null : item.id, url: item.src ?? item.url ?? null, alt: item.alt ?? item.title ?? "" });

/** Where a photo says it was taken. A partner's trip photo names a trip, not a place. */
function photoPlaces(item) {
  if (item.tags?.includes("site") || item.tags?.includes("trip-photo")) return [];
  return placeWords(item.title, item.destination);
}

/** The trip's cover, plus its other photos when they were shot as one set (kk-chakrata-01, -02 …). */
export function tripPhotos(trip, library) {
  const byId = new Map(library.map((m) => [m.id, m]));
  const coverId = [trip?.coverImageId, trip?.cardImageId, trip?.slug].find((id) => id && byId.has(id)) ?? null;
  const set = coverId?.match(/^((?:[a-z]+-){2,})\d{2}$/)?.[1];
  const more = set ? library.filter((m) => m.id !== coverId && m.id.startsWith(set) && /^\d{2}$/.test(m.id.slice(set.length))) : [];
  return { cover: coverId ? asPhoto(byId.get(coverId)) : null, more: more.slice(0, 6).map(asPhoto) };
}

/**
 * Put a photo on each day whose place the photo's own title names. Each photo
 * is used once, and a day nobody has a photo of stays without one.
 */
export function withDayPhotos(days, trip, library, used = []) {
  const where = new Set(placeWords(trip?.title, trip?.destination, trip?.places ?? []));
  const taken = new Set(used);
  return days.map((day) => {
    if (day.imageId || day.imageUrl) return day;
    const names = placeWords(day.title).filter((w) => where.has(w));
    // "Delhi to Manali" ends in Manali, so the last place named wins.
    for (const name of names.reverse()) {
      const photo = library.find((m) => !taken.has(m.id) && photoPlaces(m).includes(name));
      if (photo) {
        taken.add(photo.id);
        const { id, url } = asPhoto(photo);
        return { ...day, imageId: id, imageUrl: id ? null : url };
      }
    }
    return day;
  });
}

/** Everything the quotation takes from a trip. */
export function tripForQuote(trip, kind, library) {
  const written = planDays(trip);
  const { cover, more } = tripPhotos(trip, library);
  const total = exactDays(trip.duration);
  const days = withDayPhotos(written, trip, library, [cover?.id, ...more.map((p) => p.id)].filter(Boolean));
  return {
    kind,
    slug: trip.slug,
    title: trip.title,
    destination: trip.destination ?? null,
    duration: trip.duration ?? null,
    durationDays: total ?? (lastDay(days) || null),
    summary: trip.heroNote ?? "",
    days,
    missing: uncovered(days, total ?? lastDay(days)),
    cover,
    photos: more,
    inclusions: trip.inclusions ?? [],
    exclusions: trip.exclusions ?? [],
    price: Number(trip.price ?? trip.fromPrice) || 0,
  };
}

/** One row in the "start from a trip" list. */
export function tripCard(trip, kind, library) {
  const written = planDays(trip);
  const cover = tripPhotos(trip, library).cover;
  return {
    kind,
    slug: trip.slug,
    title: trip.title,
    destination: trip.destination ?? "",
    duration: trip.duration ?? "",
    days: lastDay(written),
    price: Number(trip.price ?? trip.fromPrice) || 0,
    photo: cover?.url ?? null,
  };
}

/** Published trips that go where the text says, closest first. */
export function rankTrips(entries, text, { days = null } = {}) {
  const wanted = placeWords(text);
  if (!wanted.length) return [];
  const has = (words, w) => words.some((x) => x === w || (w.length > 4 && x.startsWith(w)));
  return entries
    .map((entry) => {
      const { trip } = entry;
      const title = placeWords(trip.title);
      const place = placeWords(trip.destination, trip.places ?? []);
      const inDays = placeWords((trip.itinerary ?? trip.outline ?? []).map((d) => d?.title));
      let score = 0;
      for (const w of wanted) score += (has(title, w) ? 6 : 0) + (has(place, w) ? 5 : 0) + (has(inDays, w) ? 3 : 0);
      const length = exactDays(trip.duration) ?? lastDay(planDays(trip));
      if (score && days && length) score += Math.max(0, 3 - Math.abs(length - days));
      // A trip with no written days is a poor start beside one that has them.
      if (score && !planDays(trip).length) score = Math.max(1, score - 4);
      return { ...entry, score };
    })
    .filter((e) => e.score > 0)
    .sort((a, b) => b.score - a.score || String(a.trip.title).localeCompare(String(b.trip.title)));
}

/**
 * What a line has to say so that, with GST on top, `people` pay `price` each.
 *
 * GST is rounded to the rupee on the whole quotation, so the line is worked
 * back from the whole total: ₹24,900 for two is ₹49,800, never ₹49,799. The
 * line itself may then hold paise.
 */
export function beforeTax(price, taxPercent, people = 1) {
  const heads = Math.max(1, Number(people) || 1);
  const rate = (Number(taxPercent) || 0) / 100;
  const total = Math.round((Number(price) || 0) * heads);
  const tax = Math.round((total * rate) / (1 + rate));
  const net = total - tax;
  const gst = Math.round(net * rate);
  if (gst === tax) return Math.round((net / heads) * 100) / 100;
  // No whole-rupee amount makes this total: the tax tips over to the next
  // rupee, or stops short of it. Go to the paisa where it turns.
  return gst > tax
    ? Math.floor(((tax + 0.5) / rate / heads) * 100 - 0.5) / 100
    : Math.ceil(((tax - 0.5) / rate / heads) * 100) / 100;
}

/**
 * The website shows a per-person price with GST in it. A quotation adds GST
 * at the end, so the line carries the price without it and the total comes
 * back to what the customer saw.
 */
export function websitePriceLine(trip, taxPercent = 5, people = 1) {
  if (!trip?.price) return null;
  return {
    kind: "other",
    label: String(trip.title).slice(0, 160),
    detail: "",
    quantity: 1,
    unitPrice: beforeTax(trip.price, taxPercent, people),
    perPerson: true,
    unitCost: 0,
    confidence: "estimate",
  };
}

/** Photos of the places named first, the rest after, order otherwise kept. */
export function nearestFirst(items, text) {
  const wanted = placeWords(text);
  if (!wanted.length) return items;
  const near = (item) => {
    // Some website photos carry a neighbouring place as a tag, so for those
    // only the words that describe the picture count.
    const own = placeWords(item.title, item.destination, item.alt, item.builtin ? [] : item.tags ?? []);
    return wanted.filter((w) => own.includes(w)).length;
  };
  return items
    .map((item, i) => ({ item, i, n: near(item) }))
    .sort((a, b) => b.n - a.n || a.i - b.i)
    .map(({ item, n }) => (n ? { ...item, near: true } : item));
}

// ---------------------------------------------------------------------------
// Changing the plan for one customer
// ---------------------------------------------------------------------------

const span = (d) => Math.max(0, (Number(d.to) || Number(d.day)) - Number(d.day));
const at = (d, day) => ({ ...d, day, ...(span(d) ? { to: day + span(d) } : {}) });

/** Take a day out; the days after it move up. */
export function removeDay(days, index) {
  const gone = span(days[index]) + 1;
  return days.filter((_, i) => i !== index).map((d) => (d.day > days[index].day ? at(d, d.day - gone) : d));
}

/** An empty day after `index`; the days after it move down. */
export function addDayAfter(days, index) {
  const before = days[index];
  const day = before ? Number(before.to || before.day) + 1 : 1;
  const blank = { day, title: "", summary: "", imageId: null, imageUrl: null };
  const taken = days.some((d) => d.day === day);
  const rest = days.map((d) => (taken && d.day >= day ? at(d, d.day + 1) : d));
  return [...rest.slice(0, index + 1), blank, ...rest.slice(index + 1)];
}

/** Swap a day with the one above it. */
export function moveDayUp(days, index) {
  if (index < 1) return days;
  const [a, b] = [days[index - 1], days[index]];
  const first = at(b, a.day);
  const second = at(a, Number(first.to || first.day) + 1);
  return days.map((d, i) => (i === index - 1 ? first : i === index ? second : d));
}
