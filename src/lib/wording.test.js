import { describe, expect, it } from "vitest";
import { TripContentSchema, publishProblems } from "@/lib/trip-model";
import { HP_TRIPS } from "@/lib/vendors/holidays-planners";
import { RAW_TRIPS, siteSlug, tripContent } from "@/lib/vendors/kisse-kahani";
import { OWN_TRIPS, ownContent, ownSlug } from "@/lib/vendors/yaadigo-own";
import { groupTours } from "@/lib/tours";
import { packages } from "@/lib/packages";
import { contentFromPackage, contentFromTour } from "@/lib/trip-model";
import fixes from "../../content/wording/fixes.json";
import { REWRITES, WORDING_FIELDS, reworded, sameText } from "./wording";

const trips = [
  ...HP_TRIPS.filter((t) => t.publish).map((t) => ({ slug: t.slug, kind: "customized", content: t.content })),
  ...RAW_TRIPS.map((r) => ({ slug: siteSlug(r), kind: "group", content: tripContent(r) })),
  ...OWN_TRIPS.map((r) => ({ slug: ownSlug(r), kind: "group", content: ownContent(r) })),
];
// Their partner days came blank or one short. The new plan waits until Holidays
// Planners confirms it (Pankaj, Dec 25), so the day list stays as imported.
const DAYS_WAITING = new Set([
  "kerala-backpacking-adventure",
  "goa-family-delight-deluxe-tour",
  "perfect-family-break-dalhousie-delight-a-4-day-himalayan-escape",
  "kashmir-honeymoon-escape",
]);
const daysIn = (c) => Number(/(\d+)\s*D$/.exec(c.duration)[1]);

// Seven words in a row that also stand in the partner's text.
const runs = (text, n = 7) => {
  const w = String(text).toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, " ").split(/\s+/).filter(Boolean);
  return new Set(w.slice(0, Math.max(0, w.length - n + 1)).map((_, i) => w.slice(i, i + n).join(" ")));
};
const prose = (c) => [c.summary, ...c.highlights, ...c.days.map((d) => d.detail), ...c.faq.flatMap((f) => [f.q, f.a])];

describe("YaadiGo's own wording", () => {
  it("covers every published partner trip", () => {
    expect(trips.length).toBe(82);
    for (const t of trips) expect(REWRITES.has(t.slug), t.slug).toBe(true);
  });

  it.each(trips.map((t) => [t.slug, t]))("%s changes the words and nothing else", (_slug, t) => {
    const next = reworded(t.slug, t.content);
    expect(() => TripContentSchema.parse(next)).not.toThrow();
    expect(publishProblems(t.kind, next)).toEqual([]);
    for (const [key, value] of Object.entries(t.content)) {
      if (!WORDING_FIELDS.includes(key) && !["knowBefore", "exclusions"].includes(key)) expect(next[key]).toEqual(value);
    }
    expect(next.exclusions.length).toBe(t.content.exclusions.length);
    expect(next.knowBefore.length).toBe(t.content.knowBefore.length);
    // One entry per day of the trip, plus the travel nights some brochures count as day 0 and the last morning.
    if (DAYS_WAITING.has(t.slug)) expect(next.days).toEqual(t.content.days);
    else if (t.kind === "customized") expect(next.days.length).toBe(daysIn(t.content));
    else expect(next.days.map((d) => d.day)).toEqual(t.content.days.map((d) => d.day));
    expect(next.faq.length).toBeGreaterThan(0);
  });

  it("shares almost no seven-word run with the partner's text", () => {
    for (const t of trips.filter((x) => x.kind === "customized")) {
      const old = new Set(prose(t.content).flatMap((p) => [...runs(p)]));
      const next = reworded(t.slug, t.content);
      const mine = prose(DAYS_WAITING.has(t.slug) ? { ...next, days: [] } : next).flatMap((p) => [...runs(p)]);
      const same = mine.filter((r) => old.has(r));
      expect(same.length / Math.max(1, mine.length), `${t.slug}: ${same.slice(0, 3)}`).toBeLessThan(0.03);
    }
  });

  it("gives every trip its own title and summary", () => {
    const next = trips.map((t) => reworded(t.slug, t.content));
    expect(new Set(next.map((c) => c.title)).size).toBe(next.length);
    expect(new Set(next.map((c) => c.summary)).size).toBe(next.length);
  });

  it("goes back to the exact earlier text", () => {
    for (const t of trips) {
      const next = reworded(t.slug, t.content);
      expect(reworded(t.slug, next)).toBeNull();
      expect(sameText(reworded(t.slug, next, { back: true }), t.content), t.slug).toBe(true);
    }
  });

  it("leaves what someone typed in the admin alone", () => {
    const { slug, content } = trips[0];
    const edited = { ...content, summary: "Typed by hand in the admin.", days: [...content.days].reverse() };
    const next = reworded(slug, edited);
    expect(next.summary).toBe(edited.summary);
    expect(next.days).toEqual(edited.days);
    expect(next.title).not.toBe(content.title);
  });

  it("finds every small correction in the trip it is for", () => {
    const text = Object.fromEntries([
      ...groupTours.map((t) => [t.slug, JSON.stringify(contentFromTour(t))]),
      ...packages.map((p) => [p.slug, JSON.stringify(contentFromPackage(p))]),
      ...trips.map((t) => [t.slug, JSON.stringify(t.content)]),
    ]);
    for (const [slug, pairs] of Object.entries(fixes)) {
      for (const [from] of pairs) expect(text[slug], `${slug}: ${from}`).toContain(JSON.stringify(from).slice(1, -1));
    }
  });
});
