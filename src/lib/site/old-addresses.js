import { areasIn, tripTopic } from "@/lib/site/related";

/** Fixed pages of the earlier site, old path → new path. Used by next.config.mjs too. */
export { OLD_PAGES } from "./old-pages.mjs";

/** Where /tour-package/<slug> goes: the closest trip to the same place, else the list. */
export function oldAddressTarget(slug, { group = [], customised = [] } = {}) {
  let words = "";
  try {
    words = decodeURIComponent(String(slug ?? "")).replace(/[-_]+/g, " ");
  } catch {
    words = String(slug ?? "").replace(/[-_]+/g, " ");
  }
  const areas = areasIn(words);
  if (!areas.length) return "/customized-tours";
  const days = Number(/(\d+)\s*(?:d|days?)\b/i.exec(words)?.[1] ?? 0);
  const honeymoon = /honeymoon/i.test(words);
  const score = (trip) => {
    const topic = tripTopic(trip);
    const hit = topic.main.filter((a) => areas.includes(a)).length;
    if (!hit) return 0;
    return hit * 10 - topic.main.length + (honeymoon === topic.couple ? 2 : 0) + (days && topic.days === days ? 1 : 0);
  };
  const pick = (list) => list.map((t) => ({ t, s: score(t) })).filter((x) => x.s > 0).sort((a, b) => b.s - a.s)[0]?.t;
  const private_ = pick(customised);
  if (private_) return `/customized-tours/${private_.slug}`;
  const dated = pick(group);
  return dated ? `/group-tours/${dated.slug}` : "/customized-tours";
}
