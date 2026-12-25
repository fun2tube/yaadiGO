/**
 * YaadiGo's own wording for trips that arrived with a partner's text
 * (Pankaj, Dec 25, 2026: "we need to update the content to be copscape and
 * humanised if needed").
 *
 * The 75 customised trips were imported word for word from Holidays Planners'
 * system, so the same paragraphs sit on their website. The seven brochure
 * trips shared one template line. content/wording holds the rewritten text;
 * prices, days, inclusions and exclusions are not in there and never change.
 *
 * Pure: no database. lib/cms/trip-wording.js applies it to the trip records.
 */

import { HP_TRIPS } from "@/lib/vendors/holidays-planners";
import { RAW_TRIPS, siteSlug, tripContent } from "@/lib/vendors/kisse-kahani";
import { OWN_TRIPS, ownContent, ownSlug } from "@/lib/vendors/yaadigo-own";
import partnerWording from "../../content/wording/holidays-planners.json";
import groupWording from "../../content/wording/group-trips.json";
import fixes from "../../content/wording/fixes.json";

/**
 * The way back. Set this to true, merge and deploy, and the maintenance step
 * puts the partner's text back on every trip nobody has edited since.
 */
export const USE_PARTNER_TEXT = false;

/** The only fields a rewrite may touch. */
export const WORDING_FIELDS = ["title", "summary", "bestTime", "places", "highlights", "days", "faq"];

const pick = (content) => Object.fromEntries(WORDING_FIELDS.filter((f) => content?.[f] !== undefined).map((f) => [f, content[f]]));

/** slug → { from: the imported text, to: the rewritten text } */
export const REWRITES = new Map();
for (const trip of HP_TRIPS) {
  if (partnerWording[trip.slug]) REWRITES.set(trip.slug, { from: pick(trip.content), to: pick(partnerWording[trip.slug]) });
}
for (const [raws, slugOf, contentOf] of [
  [RAW_TRIPS, siteSlug, tripContent],
  [OWN_TRIPS, ownSlug, ownContent],
]) {
  for (const raw of raws) {
    const to = groupWording[slugOf(raw)];
    if (to) REWRITES.set(slugOf(raw), { from: pick(contentOf(raw)), to: pick(to) });
  }
}

/** Small corrections for one trip: [old text, new text] pairs. */
export const fixesFor = (slug) => fixes[slug] ?? [];

/** Key order does not matter: Postgres reorders the keys of stored JSON. */
function stable(value) {
  if (Array.isArray(value)) return `[${value.map(stable).join(",")}]`;
  if (value && typeof value === "object") return `{${Object.keys(value).sort().map((k) => `${k}:${stable(value[k])}`).join(",")}}`;
  return JSON.stringify(value) ?? "";
}
export const sameText = (a, b) => stable(a) === stable(b);

function swapStrings(value, pairs) {
  if (typeof value === "string") return pairs.reduce((s, [from, to]) => s.split(from).join(to), value);
  if (Array.isArray(value)) return value.map((v) => swapStrings(v, pairs));
  if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, swapStrings(v, pairs)]));
  return value;
}

/**
 * One trip's content with the new wording, or null when nothing changes.
 *
 * A field is swapped only while it still holds exactly the imported text, so
 * anything someone has typed in the admin stays. `back: true` runs the same
 * swap the other way, which is the way back after a release.
 */
export function reworded(slug, content, { back = false } = {}) {
  if (!content) return null;
  let next = content;
  const rewrite = REWRITES.get(slug);
  if (rewrite) {
    const [from, to] = back ? [rewrite.to, rewrite.from] : [rewrite.from, rewrite.to];
    for (const field of WORDING_FIELDS) {
      if (to[field] === undefined || from[field] === undefined) continue;
      if (sameText(next[field], from[field]) && !sameText(from[field], to[field])) next = { ...next, [field]: to[field] };
    }
  }
  const pairs = fixesFor(slug).map(([a, b]) => (back ? [b, a] : [a, b]));
  const fixed = swapStrings(next, pairs);
  if (!sameText(fixed, next)) next = fixed;
  return next === content ? null : next;
}
