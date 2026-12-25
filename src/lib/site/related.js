/**
 * Which trips and guides belong together.
 *
 * The trip pages used to suggest the first three trips in the list, so Spiti
 * offered Kerala and the Andamans. Here a trip is matched on the places it
 * actually goes to, then on its state or country, then on its kind and length.
 * Nothing is suggested just to fill a row.
 *
 * Pure: works on the catalogue's trip shapes and on blog posts.
 */

// place → [state or country, words that name it]
const AREAS = {
  spiti: ["himachal", "spiti|kaza|chandratal|langza|kibber|tabo|dhankar|pin valley"],
  kinnaur: ["himachal", "kinnaur|kalpa|chitkul|sangla|sarahan|nako"],
  manali: ["himachal", "manali|solang|rohtang|sissu|lahaul"],
  kasol: ["himachal", "kasol|kheerganga|parvati|manikaran|barshaini"],
  jibhi: ["himachal", "jibhi|tirthan|jalori|serolsar|banjar"],
  shimla: ["himachal", "shimla|kufri|narkanda|chail"],
  dharamshala: ["himachal", "dharamshala|mcleod ?ganj|triund|palampur|bhagsu"],
  dalhousie: ["himachal", "dalhousie|khajjiar|chamba"],
  ladakh: ["ladakh", "ladakh|leh|nubra|pangong|khardung la|tso moriri|zanskar|kargil|lamayuru"],
  kashmir: ["kashmir", "kashmir|srinagar|gulmarg|pahalgam|sonmarg|dal lake"],
  kedarkantha: ["uttarakhand", "kedarkantha|sankri|juda"],
  chopta: ["uttarakhand", "chopta|tungnath|chandrashila|deoria ?tal"],
  chardham: ["uttarakhand", "kedarnath|badrinath"],
  mussoorie: ["uttarakhand", "mussoorie|dehradun|chakrata"],
  nainital: ["uttarakhand", "nainital|bhimtal|corbett|sattal"],
  rishikesh: ["uttarakhand", "rishikesh|haridwar"],
  udaipur: ["rajasthan", "udaipur|mount abu|kumbhalgarh"],
  jaisalmer: ["rajasthan", "jaisalmer|longewala|jodhpur|sam sand"],
  jaipur: ["rajasthan", "jaipur|pushkar|agra|golden triangle"],
  ranthambore: ["rajasthan", "ranthambore|keoladeo"],
  goa: ["goa", "goa|panjim|dudhsagar"],
  kerala: ["south", "kerala|munnar|alleppey|thekkady|kochi|varkala|kovalam|kumarakom"],
  coorg: ["south", "coorg|chikmagalur|madikeri"],
  andaman: ["andaman", "andaman|havelock|neil|port blair"],
  meghalaya: ["northeast", "meghalaya|shillong|cherrapunji|dawki"],
  assam: ["northeast", "kaziranga|assam|guwahati"],
  sikkim: ["northeast", "sikkim|gangtok|darjeeling|lachung"],
  kutch: ["gujarat", "kutch|bhuj|dhordo"],
  dubai: ["uae", "dubai|abu dhabi"],
  maldives: ["maldives", "maldives|malé"],
  mauritius: ["mauritius", "mauritius"],
  bali: ["indonesia", "bali|ubud|nusa penida"],
  thailand: ["thailand", "thailand|phuket|krabi|bangkok"],
  vietnam: ["vietnam", "vietnam|hanoi|ha long|hoi an"],
  singapore: ["singapore", "singapore|malaysia|kuala lumpur"],
  srilanka: ["srilanka", "sri lanka|kandy|colombo"],
  bhutan: ["bhutan", "bhutan|paro|thimphu"],
  nepal: ["nepal", "nepal|kathmandu|pokhara"],
  europe: ["europe", "switzerland|paris|zurich|interlaken"],
  georgia: ["georgia", "georgia|tbilisi|kazbegi"],
  turkey: ["turkey", "türkiye|turkey|istanbul|cappadocia"],
};
const STATES = {
  himachal: "himachal", ladakh: "ladakh", kashmir: "kashmir", uttarakhand: "uttarakhand", rajasthan: "rajasthan",
};
// \b does not know accented letters, so the edges are spelled out.
const MATCHERS = Object.entries(AREAS).map(([id, [state, words]]) => [id, state, new RegExp(`(?:^|[^\\p{L}])(?:${words})(?=$|[^\\p{L}])`, "iu")]);

const words = (...parts) => parts.flat().filter(Boolean).join(" · ").replace(/-/g, " ");

export function areasIn(text) {
  const value = String(text ?? "");
  return MATCHERS.filter(([, , re]) => re.test(value)).map(([id]) => id);
}

function statesIn(text, areas) {
  const lower = String(text ?? "").toLowerCase();
  return new Set([...areas.map((id) => AREAS[id][0]), ...Object.keys(STATES).filter((s) => lower.includes(s))]);
}

/** What a trip is about: the places in its name first, then the ones it passes. */
export function tripTopic(trip) {
  const main = areasIn(words(trip.title));
  // Where a group trip starts is not where it goes: only a customised trip
  // lists its places by name.
  const all = areasIn(words(trip.title, trip.destination, trip.places));
  const own = main.length ? main : all;
  return {
    main: own,
    all: [...new Set([...own, ...all])],
    states: statesIn(words(trip.title, trip.destination), own),
    days: Number(/(\d+)\s*D\b/i.exec(trip.duration ?? "")?.[1] ?? /(\d+)\s*(?:–|-)?\s*\d*\s*days/i.exec(trip.duration ?? "")?.[1] ?? 0),
    couple: /honeymoon|for two|two of you/i.test(words(trip.title, trip.theme, trip.idealFor?.length === 1 ? trip.idealFor : "")),
    trek: /trek/i.test(words(trip.title, trip.theme)),
  };
}

const shared = (a, b) => a.filter((x) => b.includes(x)).length;

export function tripScore(from, to) {
  const a = tripTopic(from);
  const b = tripTopic(to);
  const sameState = [...a.states].some((s) => b.states.has(s));
  const main = shared(a.main, b.main);
  const passing = shared(a.all, b.all) - main;
  let score = main * 10 + Math.min(passing, 2) * 2 + (sameState ? 4 : 0);
  // Beach with beach, or one trip abroad with another, still compare, but only
  // when nothing closer exists.
  const abroad = from.region === "International" && to.region === "International";
  const sameKind = from.theme === to.theme && (from.region ?? "India") === (to.region ?? "India") && from.theme !== "Mountains";
  if (!score) return (abroad ? 1 : 0) + (sameKind ? 2 : 0);
  if (a.couple === b.couple) score += a.couple ? 5 : 1;
  if (a.trek && b.trek) score += 2;
  if (a.days && b.days) score += Math.max(0, 2 - Math.abs(a.days - b.days) * 0.5);
  return score;
}

const best = (from, list, limit, min) =>
  list
    .filter((t) => t.slug !== from.slug)
    .map((t, i) => ({ t, i, s: tripScore(from, t) }))
    .filter((x) => x.s >= min)
    .sort((x, y) => y.s - x.s || x.i - y.i)
    .slice(0, limit)
    .map((x) => x.t);

/** Trips someone looking at `from` would compare it with. */
export function similarTrips(from, list, { limit = 3, min = 4 } = {}) {
  const close = best(from, list, limit, min);
  return close.length ? close : best(from, list, limit, 1);
}

/** What a guide is about. `about` on the post wins; an admin post is read from its title and tags. */
export function postAreas(post) {
  if (Array.isArray(post.about) && post.about.length) return post.about;
  return areasIn(words(post.title, post.tags, post.slug));
}

/** Guides worth reading before booking this trip. */
export function guidesFor(trip, posts, limit = 4) {
  const topic = tripTopic(trip);
  return posts
    .map((post, i) => {
      const areas = postAreas(post);
      const main = shared(topic.main, areas);
      return { post, i, s: main * 10 + (main ? 0 : shared(topic.all, areas) * 2) + (main && areas.length === 1 ? 3 : 0) };
    })
    .filter((x) => x.s > 0)
    .sort((a, b) => b.s - a.s || a.i - b.i)
    .slice(0, limit)
    .map((x) => x.post);
}

/** Trips a guide leads to: the ones it names first, then the closest matches. */
export function tripsForPost(post, trips, limit = 4) {
  const named = (post.trips ?? []).map((slug) => trips.find((t) => t.slug === slug)).filter(Boolean);
  const areas = postAreas(post);
  const rest = trips
    .filter((t) => !named.includes(t))
    .map((t, i) => {
      const topic = tripTopic(t);
      return { t, i, s: shared(topic.main, areas) * 10 - topic.main.length };
    })
    .filter((x) => x.s > 0)
    .sort((a, b) => b.s - a.s || a.i - b.i)
    .map((x) => x.t);
  return [...named, ...rest].slice(0, limit);
}

/** Other guides on the same places, then on the same state. */
export function relatedPosts(post, posts, limit = 4) {
  const areas = postAreas(post);
  const states = new Set(areas.map((id) => AREAS[id]?.[0]));
  return posts
    .filter((p) => p.slug !== post.slug)
    .map((p, i) => {
      const other = postAreas(p);
      return { p, i, s: shared(areas, other) * 10 + (other.some((id) => states.has(AREAS[id]?.[0])) ? 2 : 0) };
    })
    .filter((x) => x.s > 0)
    .sort((a, b) => b.s - a.s || a.i - b.i)
    .slice(0, limit)
    .map((x) => x.p);
}
