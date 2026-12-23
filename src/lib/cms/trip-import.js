import "server-only";

import { createRecord, listRecords, mutateBy } from "@/lib/cms/records";
import { getDestinations, getTrips } from "@/lib/cms/catalogue";
import { TRIPS } from "@/lib/cms/trips";
import { contentFromPackage, contentFromTour } from "@/lib/trip-model";
import { withTripLock } from "@/lib/cms/seats";
import { RAW_TRIPS, VENDOR, missingBatches, siteSlug, tripContent, withGstIncluded } from "@/lib/vendors/kisse-kahani";
import { ADVANCE, OWN_TRIPS, ownBatches, ownContent, ownSlug } from "@/lib/vendors/yaadigo-own";
import { PAYMENT_TEST_SLUG, paymentTestBatch, paymentTestContent } from "@/lib/vendors/payment-test";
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
  const reworded = [];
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
      }
      // An own trip saved before its advance was settled: fill the advance in
      // once, without touching anything else that was edited in the admin.
      if (record && own && ADVANCE[raw.slug]) {
        await mutateBy(TRIPS, "slug", slug, (row) => {
          const patch = {};
          for (const side of ["live", "draft"]) {
            if (row?.[side] && !row[side].advanceAmount) patch[side] = { ...row[side], advanceAmount: ADVANCE[raw.slug] };
          }
          return Object.keys(patch).length ? { ...row, ...patch } : null;
        });
      }

      // Saved while the partner's "GST extra" lines were still in the text.
      if (record && !own && (withGstIncluded(record.live) || withGstIncluded(record.draft))) {
        await mutateBy(TRIPS, "slug", slug, (row) => {
          const patch = {};
          for (const side of ["live", "draft"]) {
            const fixed = withGstIncluded(row?.[side]);
            if (fixed) patch[side] = fixed;
          }
          return Object.keys(patch).length ? { ...row, ...patch } : null;
        });
        reworded.push(slug);
      }

      let added = 0;
      const outcome = await withTripLock(slug, async ({ departures }) => {
        const extra = own ? ownBatches(raw, departures, today) : missingBatches(raw, departures, today);
        added = extra.length;
        return { departures: [...departures, ...extra] };
      });
      if (!outcome.ok) throw new Error(outcome.message);
      if (added) topped.push({ slug, added });
    } catch (error) {
      failed.push({ slug, error: String(error?.message ?? error).slice(0, 200) });
    }
  }
  return { created, topped, reworded, failed };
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

/** The hidden ₹1 trip for checking real payments. Made once; an archived one stays archived. */
export async function importPaymentTestTrip({ today = new Date().toISOString().slice(0, 10) } = {}) {
  if (((await listRecords(TRIPS)) ?? []).some((r) => r.slug === PAYMENT_TEST_SLUG)) return { created: false };
  await createRecord(TRIPS, {
    slug: PAYMENT_TEST_SLUG,
    kind: "group",
    status: "internal",
    live: paymentTestContent(),
    draft: null,
    version: 0,
    source: "operator",
    sourceRef: "yaadigo/payment-test",
    redirectTo: null,
    createdByName: "Payment check",
    updatedById: null,
    updatedByName: null,
  });
  const outcome = await withTripLock(PAYMENT_TEST_SLUG, async ({ departures }) => ({ departures: [...departures, paymentTestBatch(today)] }));
  if (!outcome.ok) throw new Error(outcome.message);
  return { created: true };
}
