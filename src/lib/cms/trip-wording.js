import "server-only";

import { createRecord, listRecords, mutateBy } from "@/lib/cms/records";
import { TRIPS, TRIP_VERSIONS } from "@/lib/cms/trips";
import { reworded } from "@/lib/wording";

const BY = "YaadiGo wording";

/**
 * Put YaadiGo's own wording on the trips that still carry a partner's text
 * (lib/wording.js). Runs with the maintenance tasks after a deploy and does
 * nothing once done.
 *
 * Every trip it changes keeps both texts in `tripVersions`: the page as it was
 * and the page as it is now. To go back, set USE_PARTNER_TEXT in
 * lib/wording.js and deploy, or call the maintenance endpoint with ?wording=back.
 */
export async function refreshTripWording({ back = false } = {}) {
  const changed = [];
  const failed = [];
  for (const { slug } of (await listRecords(TRIPS)) ?? []) {
    try {
      const snapshots = [];
      const saved = await mutateBy(TRIPS, "slug", slug, (row) => {
        snapshots.length = 0;
        if (!row) return null;
        const live = reworded(slug, row.live, { back });
        const draft = reworded(slug, row.draft, { back });
        if (!live && !draft) return null;

        const now = new Date().toISOString();
        const patch = { ...row, updatedAt: now, updatedByName: BY };
        if (draft) patch.draft = draft;
        if (live) {
          const version = (row.version ?? 0) + 1;
          const base = { tripSlug: slug, kind: row.kind, status: row.status, publishedByName: BY };
          snapshots.push({ ...base, key: `${slug}@${row.version ?? 0}`, version: row.version ?? 0, content: row.live, publishedAt: row.publishedAt ?? now });
          snapshots.push({ ...base, key: `${slug}@${version}`, version, content: live, publishedAt: now });
          Object.assign(patch, { live, version });
        }
        return patch;
      });
      if (!saved || !snapshots.length) {
        if (saved) changed.push(slug);
        continue;
      }
      const kept = new Set(((await listRecords(TRIP_VERSIONS)) ?? []).filter((v) => v.tripSlug === slug).map((v) => v.key));
      for (const snapshot of snapshots) if (!kept.has(snapshot.key)) await createRecord(TRIP_VERSIONS, snapshot);
      changed.push(slug);
    } catch (error) {
      failed.push({ slug, error: String(error?.message ?? error).slice(0, 200) });
    }
  }
  return { changed, failed };
}
