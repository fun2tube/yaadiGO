import "server-only";

import sitemap from "@/app/sitemap";
import { listRecords, upsertBy } from "@/lib/cms/records";
import { SITE_SETTINGS } from "@/lib/cms/site-settings";
import { SITE_URL } from "@/lib/site";
import { changesSince, publicPages } from "@/lib/seo/indexnow-shared";

/**
 * Tells Bing (and the other search engines that share IndexNow) which public
 * pages are new, changed or gone, so they need not wait for the next crawl.
 * Google does not take part; it reads the sitemap.
 *
 * The key is public by design: the search engine reads public/<key>.txt to
 * see that whoever sent the list also runs the site.
 *
 * Off unless INDEXNOW=on, which only the live server sets, so a test copy
 * never announces yaadigo.com's pages.
 */
export const INDEXNOW_KEY = "1e0e06c1c3e1e06f1c099ff60dcf5e4e";
const ENDPOINT = "https://api.indexnow.org/indexnow";
const RECORD = "indexnow";

export async function announceChanges({ send = fetch, enabled = process.env.INDEXNOW === "on" } = {}) {
  if (!enabled) return { skipped: true };

  const now = publicPages(await sitemap());
  const saved = (await listRecords(SITE_SETTINGS)).find((row) => row.key === RECORD);
  const { paths, reason } = changesSince(saved?.sent, now);
  if (!paths.length) return { sent: 0, ...(reason ? { reason } : {}) };

  const response = await send(ENDPOINT, {
    method: "POST",
    headers: { "Content-Type": "application/json; charset=utf-8" },
    body: JSON.stringify({
      host: new URL(SITE_URL).host,
      key: INDEXNOW_KEY,
      keyLocation: `${SITE_URL}/${INDEXNOW_KEY}.txt`,
      urlList: paths.map((path) => `${SITE_URL}${path}`),
    }),
    signal: AbortSignal.timeout(20_000),
  });
  // 200 is taken, 202 is taken while they read the key file. Anything else is
  // not remembered, so the same pages go again at the next run.
  if (response.status !== 200 && response.status !== 202) return { sent: 0, failed: response.status, waiting: paths.length };

  await upsertBy(SITE_SETTINGS, "key", RECORD, { sent: now });
  return { sent: paths.length, status: response.status };
}
