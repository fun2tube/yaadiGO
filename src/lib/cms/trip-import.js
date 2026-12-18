import "server-only";

import { createRecord, listRecords, updateRecord } from "@/lib/cms/records";
import { getDestinations, getTrips } from "@/lib/cms/catalogue";
import { TRIPS } from "@/lib/cms/trips";
import { contentFromPackage, contentFromTour } from "@/lib/trip-model";
import { withTripLock } from "@/lib/cms/seats";
import { RAW_TRIPS, VENDOR, missingBatches, siteSlug, tripContent } from "@/lib/vendors/kisse-kahani";
import { OWN_TRIPS, ownBasePrice, ownBatches, ownContent, ownSlug } from "@/lib/vendors/yaadigo-own";
import { HP_TRIPS, hpRecord } from "@/lib/vendors/holidays-planners";

/**
 * Move the trips that still live in code (lib/tours.js, lib/packages.js) into
 * the `trips` table (docs/design/ai-cofounder.md §6a, phase 1d).
 *
 * Each record is built from the trip AS VISITORS SEE IT NOW (code plus any
 * legacy admin override), through the same conversion the editor uses when a
 * coded trip is first edited, so the page does not change. Proven for all 34
 * by lib/trip-model.parity.test.js.
 *
 * Idempotent: a trip that already has a record is left alone, so this runs
 * after every deploy (/api/cron/maintenance) and does nothing once done. Two
 * runs at once cannot double a trip: `trips.slug` is UNIQUE, and the loser's
 * insert is skipped.
 *
 * Departures and seats are not part of this: they stay where the booking code
 * moves them.
 */
export async function importCodeTrips() {
  const existing = new Set(((await listRecords(TRIPS)) ?? []).map((r) => r.slug));
  const [tours, packages] = await Promise.all([
    getTrips({ includeUnpublished: true }),
    getDestinations({ includeUnpublished: true }),
  ]);

  const candidates = [
    ...tours.filter((t) => !t.managed).map((t) => ({ kind: "group", item: t, content: () => contentFromTour(t) })),
    ...packages.filter((p) => !p.managed).map((p) => ({ kind: "customized", item: p, content: () => contentFromPackage(p) })),
  ];

  const moved = [];
  const skipped = [];
  const failed = [];
  for (const { kind, item, content } of candidates) {
    if (existing.has(item.slug)) {
      skipped.push(item.slug);
      continue;
    }
    try {
      const live = content();
      await createRecord(TRIPS, {
        slug: item.slug,
        kind,
        // A coded trip an old override had hidden stays hidden.
        status: item.published === false ? "internal" : "published",
        live,
        draft: null,
        version: 0,
        source: "code",
        sourceRef: null,
        redirectTo: null,
        createdByName: "Moved from code",
        updatedById: null,
        updatedByName: null,
      });
      moved.push(item.slug);
    } catch (error) {
      // Most likely a concurrent run got there first (unique slug); either
      // way it must not stop the rest.
      failed.push({ slug: item.slug, error: String(error?.message ?? error).slice(0, 200) });
    }
  }
  return { moved, skipped, failed };
}

/**
 * Put Kisse Kahani's trips on the site (Pankaj, Dec 18, 2026) and keep a
 * batch on every Friday for the next KK_WEEKS_AHEAD weeks. YaadiGo's own
 * trips (Kedarkantha) arrive as drafts with their batches ready.
 *
 * Runs after every deploy with the code-trip move. A trip that already has a
 * record is left as the admin last saved it (an edit, an archive or a pause
 * sticks); only Fridays with no batch are added, under the trip's lock, so a
 * booked or closed batch is never touched.
 */
export async function importVendorTrips({ today = new Date().toISOString().slice(0, 10) } = {}) {
  const existing = new Map(((await listRecords(TRIPS)) ?? []).map((r) => [r.slug, r]));
  const created = [];
  const topped = [];
  const refreshed = [];
  const failed = [];
  const jobs = [
    ...RAW_TRIPS.map((raw) => ({ raw, slug: siteSlug(raw), own: false })),
    ...OWN_TRIPS.map((raw) => ({ raw, slug: ownSlug(raw), own: true })),
  ];
  for (const { raw, slug, own } of jobs) {
    try {
      const record = existing.get(slug);
      if (!record && own) {
        // YaadiGo's own trip waits as a draft until its open points are settled.
        await createRecord(TRIPS, {
          slug,
          kind: "group",
          status: "draft",
          live: null,
          draft: ownContent(raw),
          version: 0,
          source: "operator",
          sourceRef: `yaadigo/${raw.slug}`,
          redirectTo: null,
          createdByName: "YaadiGo trip file",
          updatedById: null,
          updatedByName: null,
        });
        created.push(slug);
      } else if (!record) {
        await createRecord(TRIPS, {
          slug,
          kind: "group",
          status: "published",
          live: tripContent(raw),
          draft: null,
          version: 0,
          source: "vendor",
          sourceRef: `${VENDOR.id}/${raw.slug}`,
          redirectTo: null,
          createdByName: `Partner: ${VENDOR.name}`,
          updatedById: null,
          updatedByName: null,
        });
        created.push(slug);
      } else if (record.status === "archived") {
        continue;
      } else if (untouched(record)) {
        // Nobody has saved this trip in the admin, so it is still exactly what
        // the trip file produced: bring it up to date with the file (new
        // summary, FAQ, prices). A trip anyone has edited is left alone.
        const field = own ? "draft" : "live";
        const fresh = own ? ownContent(raw) : tripContent(raw);
        if (record[field] && JSON.stringify(record[field]) !== JSON.stringify(fresh)) {
          await updateRecord(TRIPS, record.id, { [field]: fresh });
          refreshed.push(slug);
        }
      }
      let added = 0;
      const outcome = await withTripLock(slug, async ({ departures, states }) => {
        const extra = own ? ownBatches(raw, departures, today) : missingBatches(raw, departures, today);
        added = extra.length;
        // YaadiGo's own trip: a batch nobody has booked or held takes the
        // current price from the file; a batch with any seat taken keeps its own.
        const price = own ? ownBasePrice(raw) : null;
        const kept = departures.map((d, i) =>
          own && d.price !== price && !states[i]?.booked && !states[i]?.held && d.start >= today ? { ...d, price } : d,
        );
        return { departures: [...kept, ...extra] };
      });
      if (!outcome.ok) throw new Error(outcome.message);
      if (added) topped.push({ slug, added });
    } catch (error) {
      failed.push({ slug, error: String(error?.message ?? error).slice(0, 200) });
    }
  }
  return { created, topped, refreshed, failed };
}

/** Never saved by a person in the admin: still what the import wrote. */
function untouched(record) {
  return !record.updatedById && !record.updatedByName && !(record.version > 0);
}

/**
 * Put Holidays Planners' customised trips on the site (Pankaj, Dec 18, 2026).
 * Runs after every deploy. A trip that already has a record, under any status,
 * is left exactly as the admin last saved it: only missing trips are added.
 */
export async function importCustomisedVendorTrips() {
  const existing = new Set(((await listRecords(TRIPS)) ?? []).map((r) => r.slug));
  const created = [];
  const failed = [];
  for (const trip of HP_TRIPS) {
    if (existing.has(trip.slug)) continue;
    try {
      await createRecord(TRIPS, hpRecord(trip));
      created.push(trip.slug);
    } catch (error) {
      failed.push({ slug: trip.slug, error: String(error?.message ?? error).slice(0, 200) });
    }
  }
  return { created: created.length, failed };
}
