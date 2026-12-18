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

export function ownContent(raw) {
  const place = String(raw.destination).replace(/\s*\([^)]*\)\s*$/, "");
  return TripContentSchema.parse({
    title: raw.name,
    destination: place,
    region: "India",
    theme: "Mountains",
    duration: raw.duration.label,
    summary: `${raw.duration.label} snow trek from Dehradun to the ${raw.altitude.replace(/^Summit about /, "")} Kedarkantha summit. Run by YaadiGo.`,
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
