/**
 * Trips YaadiGo runs itself, from content/operators/yaadigo/trips.
 *
 * Kedarkantha (Pankaj, Dec 18, 2026: "yaadigo will do it itself"). It goes
 * into the admin as a DRAFT with its Friday batches ready, and is published
 * from the trip editor. Settled since: Dehradun pickup and drop 11 AM-12 PM,
 * Rs 5,999 triple / Rs 6,499 double per person with GST included, a
 * non-refundable Rs 1,500 per person booking amount online and the rest on
 * the departure day, basic gear included (anything more rented locally), and a
 * signed online medical declaration instead of a doctor's certificate.
 */

import { TripContentSchema } from "@/lib/trip-model";
import kedarkantha from "../../../content/operators/yaadigo/trips/kedarkantha.json";
import { SHARING_KINDS } from "@/lib/partners/offers-shared";
import { pricesOf, upcomingFridays } from "@/lib/vendors/kisse-kahani";

export const OWN_TRIPS = [kedarkantha];

/** Kedarkantha batch size: the brochure's group size. */
const SEATS = { kedarkantha: 30 };
const CUTOFF_DAYS = 3;
const DAY = 86_400_000;
const iso = (t) => new Date(t).toISOString().slice(0, 10);

export function ownSlug(raw) {
  return `${raw.slug}-trek`.replace(/-trek-trek$/, "-trek");
}

/** Cheapest per-person price: the batch price; dearer sharing is a delta on it. */
export function ownBasePrice(raw) {
  return Math.min(...Object.values(pricesOf(raw)));
}

function ownSharing(raw) {
  const prices = pricesOf(raw);
  const base = ownBasePrice(raw);
  return SHARING_KINDS.filter((k) => prices[k.id] != null).map((k) => ({
    id: k.id,
    label: k.label,
    // Tents on the trek, a room at the Sankri guest house.
    detail: k.detail.replace(/ to a room$/, " to a tent or room"),
    delta: prices[k.id] - base,
  }));
}

const text = (v) => (typeof v === "string" ? v : (v?.totalKm ?? v?.label ?? ""));

const rupees = (n) => `₹${Number(n).toLocaleString("en-IN")}`;
const when = (raw) => raw.pickup.time.replace(/, Day 1.*$/, "");

/** One or two lines an assistant can quote as-is: what, where, how long, price. */
export function ownSummary(raw) {
  return `Kedarkantha Trek: a ${raw.duration.label} winter snow trek to the 3,810 m (12,500 ft) summit in Uttarakhand, Dehradun to Dehradun via Sankri. Every Friday, from ${rupees(ownBasePrice(raw))} per person including GST, with meals, tents, guide and basic gear. Run by YaadiGo.`.slice(0, 400);
}

/** Questions people search and ask assistants, answered from the trip file. */
export function ownFaq(raw) {
  const p = pricesOf(raw);
  const days = raw.itinerary.filter((d) => d.trekKm).map((d) => `Day ${d.day}: ${d.trekKm} km`).join(", ");
  return [
    { q: "How much does the Kedarkantha trek cost?", a: `${rupees(p.triple)} per person on triple sharing and ${rupees(p.double)} on double sharing, Dehradun to Dehradun, GST included.` },
    { q: "Where does the Kedarkantha trek start?", a: `In Dehradun. Pickup is ${when(raw)} on Friday, then a drive of about 240 km (10 hours) to Sankri, the base village. Drop is back in Dehradun, ${raw.drop.time}.` },
    { q: "When are the departures?", a: "Every Friday. The snow season is December to April; the trek also runs April to June." },
    { q: "How long and how difficult is the Kedarkantha trek?", a: `${raw.duration.label}, about ${raw.trekDistance.totalKm.replace(/^About /, "")} of walking over four days (${days}). It is a moderate trek, suitable for fit beginners, with a summit of 3,810 m (12,500 ft).` },
    { q: "What is included?", a: `${raw.inclusions.join("; ")}.` },
    { q: "What is not included?", a: `${raw.exclusions.join("; ")}; travel from your city to Dehradun.` },
    { q: "How do I book, and can I cancel?", a: `Pay ${rupees(raw.booking.bookingAmount)} per person online to book; the rest is paid on the departure day. The booking amount is non-refundable.` },
    { q: "What is the minimum age?", a: `${raw.minAge} years. Travellers under 18 come with a parent or guardian.` },
    { q: "Do I need a medical certificate?", a: "No. Every traveller signs YaadiGo's online medical and fitness declaration before departure." },
    { q: "Do I need my own trekking gear?", a: `${raw.gear.included}. ${raw.gear.extra}. Bring warm layers and trekking shoes with good grip.` },
    { q: "Is altitude sickness a risk on Kedarkantha?", a: "The summit is not extremely high, but some people feel it if they climb fast. Drink water, go at the guide's pace and tell the trek leader early about a headache or nausea; they decide on descending." },
  ];
}

export function ownContent(raw) {
  const place = String(raw.destination).replace(/\s*\([^)]*\)\s*$/, "");
  return TripContentSchema.parse({
    title: `${raw.name} from Dehradun`,
    destination: place,
    region: "India",
    theme: "Mountains",
    duration: raw.duration.label,
    summary: ownSummary(raw),
    faq: ownFaq(raw),
    coverImageId: `yg-${raw.media.images[0].file.replace(/\.webp$/, "")}`,
    highlights: [raw.altitude, text(raw.trekDistance) && `${text(raw.trekDistance)} of trekking`, raw.difficulty]
      .filter(Boolean)
      .map((t) => t.replace(/\s*\(brochure[^)]*\)/i, "")),
    days: raw.itinerary.map((d) => ({ day: d.day, title: d.title, detail: d.detail })),
    inclusions: raw.inclusions,
    exclusions: [...raw.exclusions, "Travel from your city to Dehradun and back"],
    knowBefore: [
      `Minimum age ${raw.minAge}.`,
      `Season: ${raw.season.replace(/\s*\(brochure[^)]*\)/i, "")}.`,
      `Pickup and drop in Dehradun, ${raw.pickup.time.replace(/, Day 1.*$/, "")}. Departures every Friday.`,
      "Prices include GST.",
      `Book with ₹${raw.booking.bookingAmount.toLocaleString("en-IN")} per person online (non-refundable); pay the rest on the departure day.`,
      `${raw.gear.included}. ${raw.gear.extra}.`,
      "Every traveller signs YaadiGo's online medical declaration before departure. No doctor's certificate is needed.",
    ],
    groupSize: `Up to ${raw.groupSize.max}`,
    ageGroup: `${raw.minAge}+`,
    advanceAmount: raw.booking.bookingAmount,
    sharing: ownSharing(raw),
    pickups: [{ id: "dehradun", city: "Dehradun", detail: `Pickup ${raw.pickup.time.replace(/, Day 1.*$/, "")} on the Friday`, delta: 0 }],
  });
}

export function ownBatches(raw, existing, today) {
  const taken = new Set(existing.map((d) => d.start));
  const slug = ownSlug(raw);
  const lastDay = Math.max(...raw.itinerary.map((d) => Number(d.day)));
  return upcomingFridays(today)
    .filter((start) => !taken.has(start))
    .map((start) => ({
      id: `${slug}-${start}`,
      start,
      // Day 1 is the Friday, so the last day is lastDay - 1 days later.
      end: iso(Date.parse(`${start}T00:00:00Z`) + (lastDay - 1) * DAY),
      price: ownBasePrice(raw),
      capacity: SEATS[raw.slug] ?? 20,
      minToRun: 0,
      cutoffDays: CUTOFF_DAYS,
    }));
}
