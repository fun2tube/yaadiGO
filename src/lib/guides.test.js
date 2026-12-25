import { describe, expect, it } from "vitest";
import { guides } from "./guides";
import { posts } from "./posts";
import { groupTours } from "./tours";
import { packages } from "./packages";
import { HP_TRIPS } from "./vendors/holidays-planners";
import { RAW_TRIPS, siteSlug } from "./vendors/kisse-kahani";
import { OWN_TRIPS, ownSlug } from "./vendors/yaadigo-own";
import { bodyToText, fillPrices, textToBody, withoutMarks } from "./blog/shared";

const slugs = new Set([
  ...groupTours.map((t) => t.slug),
  ...packages.map((p) => p.slug),
  ...HP_TRIPS.filter((t) => t.publish).map((t) => t.slug),
  ...RAW_TRIPS.map(siteSlug),
  ...OWN_TRIPS.map(ownSlug),
]);
const all = [...guides, ...posts];
const textOf = (p) => [p.title, p.excerpt, bodyToText(p.body), ...(p.faqs ?? []).flatMap((f) => [f.q, f.a])].join("\n");

describe("guides", () => {
  it("has ten new guides, all addresses different", () => {
    expect(guides.length).toBe(10);
    expect(new Set(all.map((p) => p.slug)).size).toBe(all.length);
  });

  it.each(all.map((p) => [p.slug, p]))("%s names only real trips and real sources", (_slug, post) => {
    const text = textOf(post);
    const used = [...(post.trips ?? []), ...post.body.flatMap((b) => b.trips ?? []), ...[...text.matchAll(/\{\{price:([a-z0-9-]+)\}\}/g)].map((m) => m[1])];
    for (const slug of used) expect(slugs.has(slug), slug).toBe(true);
    const marks = [...text.matchAll(/\[(\d+)\]/g)].map((m) => Number(m[1]));
    for (const n of marks) expect(post.sources?.[n - 1], `[${n}]`).toBeTruthy();
    // Every source is used, and every one is a real address.
    (post.sources ?? []).forEach((s, i) => {
      expect(marks, s.label).toContain(i + 1);
      expect(s.url).toMatch(/^https:\/\//);
    });
    expect(post.excerpt.length).toBeLessThanOrEqual(160);
    expect(text).not.toMatch(/ — |our travellers|we hear|we see|our guests|genuinely|honest/i);
  });

  it("keeps a trip list through the admin's text editor", () => {
    const body = [{ h: "Trips" }, { trips: ["a-b", "c"] }, "Text [1]"];
    expect(textToBody(bodyToText(body))).toEqual(body);
  });

  it("fills in live prices and drops the marks for search engines", () => {
    expect(fillPrices("From {{price:a}} or {{price:gone}}.", (s) => ({ a: 15500 })[s])).toBe("From ₹15,500 or the price on its trip page.");
    expect(withoutMarks("Closed in winter. [1] [3]")).toBe("Closed in winter.");
  });
});
