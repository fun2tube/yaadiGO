/**
 * Holidays Planners, YaadiGo's partner for customised trips (Pankaj, Dec 18,
 * 2026): "its not for the fixed departure booking we will sell leads to
 * holidaysplanners".
 *
 * Their published trips come from their own trip system (account 4 of the
 * travel backend), exported read-only and mapped by
 * content/vendors/holidays-planners/build.py into the site's trip shape.
 * Every trip is a customised trip: visitors ask for a quote, and the
 * enquiry becomes a lead offered to Holidays Planners first
 * (lib/marketplace/lead-sales.js). No dates, no booking amount, no fee.
 *
 * Pure: no database, so it can be tested on its own.
 */

import { TripContentSchema } from "@/lib/trip-model";
import data from "../../../content/vendors/holidays-planners/trips.json";

export const HP_VENDOR = { id: "holidays-planners", name: "Holidays Planners" };

/** Every trip in the export, validated into the site's trip content. */
export const HP_TRIPS = data.trips.map((t) => ({
  slug: t.slug,
  sourceRef: `${HP_VENDOR.id}/${t.slug}`,
  // A trip with no price yet arrives as a draft for the team to price.
  publish: Boolean(t.publish),
  content: TripContentSchema.parse(t.content),
}));

/** The trips record for one exported trip. */
export function hpRecord(trip) {
  return {
    slug: trip.slug,
    kind: "customized",
    status: trip.publish ? "published" : "draft",
    live: trip.publish ? trip.content : null,
    draft: trip.publish ? null : trip.content,
    version: 0,
    source: "vendor",
    sourceRef: trip.sourceRef,
    redirectTo: null,
    createdByName: `Partner: ${HP_VENDOR.name}`,
    updatedById: null,
    updatedByName: null,
  };
}
