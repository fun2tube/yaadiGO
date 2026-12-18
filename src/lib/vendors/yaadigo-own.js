/**
 * Trips YaadiGo runs itself, from content/operators/yaadigo/trips.
 *
 * Kedarkantha (Pankaj, Dec 18, 2026: "yaadigo will do it itself"). It goes
 * into the admin as a DRAFT with its Friday batches ready: the pickup and drop
 * points in Dehradun, GST and the advance are not settled yet, so it is
 * published from the trip editor once they are.
 */

import { TripContentSchema } from "@/lib/trip-model";
import kedarkantha from "../../../content/operators/yaadigo/trips/kedarkantha.json";
import { upcomingFridays } from "@/lib/vendors/kisse-kahani";

export const OWN_TRIPS = [kedarkantha];

/** Kedarkantha batch size: the brochure's group size. */
const SEATS = { kedarkantha: 30 };
/** Advance per person (Pankaj, Dec 18, 2026: Kedarkantha "1500 per person advance"). */
export const ADVANCE = { kedarkantha: 1500 };
const CUTOFF_DAYS = 3;
const DAY = 86_400_000;
const iso = (t) => new Date(t).toISOString().slice(0, 10);

export function ownSlug(raw) {
  return `${raw.slug}-trek`.replace(/-trek-trek$/, "-trek");
}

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
    highlights: [raw.altitude, raw.trekDistance, raw.difficulty].filter(Boolean).map((t) => t.replace(/\s*\(brochure[^)]*\)/i, "")),
    days: raw.itinerary.map((d) => ({ day: d.day, title: d.title, detail: d.detail })),
    inclusions: raw.inclusions,
    exclusions: [...raw.exclusions, "Travel from your city to Dehradun and back"],
    knowBefore: [
      `Minimum age ${raw.minAge}.`,
      `Season: ${raw.season.replace(/\s*\(brochure[^)]*\)/i, "")}.`,
      "Gear on rent: trekking poles ₹200, head torch ₹150, poncho ₹200, jacket ₹400, trekking shoes ₹400.",
      "Pickup and drop are in Dehradun.",
    ],
    groupSize: `Up to ${raw.groupSize.max}`,
    ageGroup: `${raw.minAge}+`,
    advanceAmount: ADVANCE[raw.slug] ?? 0,
    sharing: [{ id: "tent", label: "Tent sharing", detail: "Triple or double tents", delta: 0 }],
    pickups: [{ id: "dehradun", city: "Dehradun", detail: "Pickup point shared before departure", delta: 0 }],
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
      price: raw.pricePerPerson.amount,
      capacity: SEATS[raw.slug] ?? 20,
      minToRun: 0,
      cutoffDays: CUTOFF_DAYS,
    }));
}
