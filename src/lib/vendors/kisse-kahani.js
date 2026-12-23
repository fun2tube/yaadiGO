/**
 * Kisse Kahani, YaadiGo's first trip partner (Dec 18, 2026).
 *
 * Their six trips come from their brochures, extracted to JSON in
 * content/vendors/kisse-kahani/trips (prices and text as printed). This module
 * turns each one into the trip shape the site already renders, plus a batch
 * every Friday. Pure: no database, so it can be tested on its own.
 *
 * Terms from Pankaj (Dec 18): YaadiGo earns a fixed 15% per booking, and every
 * trip leaves every Friday. The booking amount is that 15% fee, worked out the
 * same way a partner's online batch works it out (minBookingAmount).
 */

import { TripContentSchema } from "@/lib/trip-model";
import { SHARING_KINDS, minBookingAmount } from "@/lib/partners/offers-shared";

import chakrata from "../../../content/vendors/kisse-kahani/trips/chakrata.json";
import choptaTungnath from "../../../content/vendors/kisse-kahani/trips/chopta-tungnath.json";
import jibhiTirthan from "../../../content/vendors/kisse-kahani/trips/jibhi-tirthan.json";
import manaliKasol from "../../../content/vendors/kisse-kahani/trips/manali-kasol.json";
import manaliSissuKasol from "../../../content/vendors/kisse-kahani/trips/manali-sissu-kasol.json";
import udaipurMountAbu from "../../../content/vendors/kisse-kahani/trips/udaipur-mount-abu.json";

export const VENDOR = { id: "kisse-kahani", name: "Kisse Kahani" };

/** YaadiGo's fee on every booking: 15% (Pankaj, Dec 18). */
export const KK_FEE_BPS = 1500;
/** Places per Friday batch until the partner tells us their group size. */
export const KK_SEATS_PER_BATCH = 20;
/** How many Fridays ahead the site shows. Topped up on every deploy. */
export const KK_WEEKS_AHEAD = 12;
/** Bookings close this many days before the Friday departure. */
export const KK_CUTOFF_DAYS = 2;

export const RAW_TRIPS = [chakrata, choptaTungnath, jibhiTirthan, manaliKasol, manaliSissuKasol, udaipurMountAbu];

/** Manali Sissu has no photos of its own; Hadimba temple is its Day 1. */
const COVER_FALLBACK = { "manali-sissu-kasol": "kk-manali-kasol-02" };

export function siteSlug(raw) {
  return `${raw.slug}-from-delhi`;
}

export function imageId(file) {
  return `kk-${String(file).replace(/\.webp$/, "")}`;
}

/** Sharing prices by kind, whole rupees per person, as printed. */
export function pricesOf(raw) {
  const prices = {};
  for (const row of raw.pricePerPerson?.sharing ?? []) prices[row.type] = row.amount;
  return prices;
}

function pickupLine(raw) {
  const point = String(raw.pickup?.point ?? "");
  const time = String(raw.pickup?.time ?? "");
  if (raw.slug === "udaipur-mount-abu") return "Boarding point in Delhi shared before departure, 9 PM";
  if (/^not stated/i.test(time)) return `${point}. Boarding time shared 24 hours before`;
  return `${point.replace(/, Delhi$/, "")}, ${time.replace(/^0/, "").replace(/ \(Day 0\)$/, "")}`;
}

const GST_EXTRA_LINE = "Prices are per person and do not include 5% GST.";
const GST_INCLUDED_LINE = "Prices are per person and include GST.";
const saysGstExtra = (line) => /^\s*\+?\s*5% GST \(extra\)\s*$/i.test(String(line));

/**
 * The price on the site includes GST (Pankaj, Dec 23), though the partner's
 * brochure adds 5% on top. Takes the brochure's "GST extra" lines out of a
 * trip's text and leaves every other word alone. Null when nothing changes.
 */
export function withGstIncluded(content) {
  if (!content) return null;
  const exclusions = content.exclusions ?? [];
  const knowBefore = content.knowBefore ?? [];
  if (!exclusions.some(saysGstExtra) && !knowBefore.includes(GST_EXTRA_LINE)) return null;
  return {
    ...content,
    exclusions: exclusions.filter((line) => !saysGstExtra(line)),
    knowBefore: knowBefore.map((line) => (line === GST_EXTRA_LINE ? GST_INCLUDED_LINE : line)),
  };
}

/** The trip as the admin's content shape, ready to publish. */
export function tripContent(raw) {
  const prices = pricesOf(raw);
  const base = Math.min(...Object.values(prices));
  const sharing = SHARING_KINDS.filter((k) => prices[k.id] != null).map((k) => ({
    id: k.id,
    label: k.label,
    detail: k.detail,
    delta: prices[k.id] - base,
  }));
  const days = raw.itinerary.map((d) => ({ day: d.day, title: d.title, detail: d.detail }));
  const middle = days.filter((d) => Number(d.day) > 0 && Number(d.day) < days.length - 1);
  const place = String(raw.destination).replace(/\s*\([^)]*\)\s*$/, "");
  const pickup = pickupLine(raw);

  return TripContentSchema.parse({
    title: `${raw.name} from Delhi`,
    destination: place,
    region: "India",
    theme: raw.slug === "udaipur-mount-abu" ? "Culture" : "Mountains",
    duration: raw.duration.label,
    summary: `${raw.duration.label} from Delhi, leaving every Friday night: ${place}. Run by our trip partner ${VENDOR.name}.`,
    coverImageId: COVER_FALLBACK[raw.slug] ?? imageId(raw.media.images[0].file),
    highlights: middle.map((d) => d.title),
    days,
    inclusions: raw.inclusions,
    exclusions: raw.exclusions.filter((line) => !saysGstExtra(line)),
    knowBefore: [
      `Leaves every Friday night. Pickup: ${pickup}.`,
      GST_INCLUDED_LINE,
      "Carry a government photo ID: Aadhaar, driving licence or passport.",
      "Hotel and camp names are shared after booking.",
      `This trip is run by our partner ${VENDOR.name}. YaadiGo's booking terms apply.`,
    ],
    advanceAmount: minBookingAmount(prices, { commissionBps: KK_FEE_BPS }),
    sharing,
    pickups: [{ id: "delhi", city: "Delhi", detail: pickup.slice(0, 160), delta: 0 }],
  });
}

const DAY = 86_400_000;
const iso = (t) => new Date(t).toISOString().slice(0, 10);

/** The next `weeks` Fridays after `today` (YYYY-MM-DD), never today itself. */
export function upcomingFridays(today, weeks = KK_WEEKS_AHEAD) {
  let t = Date.parse(`${today}T00:00:00Z`) + DAY;
  while (new Date(t).getUTCDay() !== 5) t += DAY;
  return Array.from({ length: weeks }, (_, i) => iso(t + i * 7 * DAY));
}

/**
 * The Friday batches a trip is missing. Batches already there (booked,
 * edited or closed by the desk) are never touched; only absent Fridays are
 * added.
 */
export function missingBatches(raw, existing, today) {
  const taken = new Set(existing.map((d) => d.start));
  const ids = new Set(existing.map((d) => d.id));
  const slug = siteSlug(raw);
  const lastDay = Math.max(...raw.itinerary.map((d) => Number(d.day)));
  const price = Math.min(...Object.values(pricesOf(raw)));
  return upcomingFridays(today)
    .filter((start) => !taken.has(start))
    .map((start) => {
      let id = `${slug}-${start}`;
      for (let n = 2; ids.has(id); n += 1) id = `${slug}-${start}-${n}`;
      return {
        id,
        start,
        end: iso(Date.parse(`${start}T00:00:00Z`) + lastDay * DAY),
        price,
        capacity: KK_SEATS_PER_BATCH,
        minToRun: 0,
        cutoffDays: KK_CUTOFF_DAYS,
      };
    });
}
