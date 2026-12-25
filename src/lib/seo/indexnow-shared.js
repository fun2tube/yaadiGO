import { SITE_URL } from "@/lib/site";

/** The only kinds of address that may ever be announced. Everything else stays out, sitemap or not. */
const PUBLIC =
  /^\/(?:|(?:group-tours|customized-tours|blog)(?:\/[a-z0-9-]+)?|plan|chat|corporate|about|contact|offers|privacy|terms|refunds|cookies|credits)$/;

/** Sitemap entries as { path: last changed }, public pages only. */
export function publicPages(entries) {
  const pages = {};
  for (const { url, lastModified } of entries) {
    if (!url.startsWith(`${SITE_URL}/`)) continue;
    const path = url.slice(SITE_URL.length);
    if (PUBLIC.test(path)) pages[path] = new Date(lastModified).toISOString();
  }
  return pages;
}

/**
 * Paths that are new, changed or gone since the last list went out.
 *
 * A list that suddenly lost half its pages is far more likely a database
 * hiccup than a decision, so nothing is announced then.
 */
export function changesSince(before = {}, now) {
  const old = Object.keys(before);
  const current = Object.keys(now);
  if (current.length < old.length / 2) return { paths: [], reason: "too many pages missing at once" };
  const gone = old.filter((path) => !(path in now) && PUBLIC.test(path));
  return { paths: [...current.filter((path) => before[path] !== now[path]), ...gone] };
}
