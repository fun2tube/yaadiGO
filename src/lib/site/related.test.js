import { describe, expect, it } from "vitest";
import { groupTours } from "@/lib/tours";
import { packages } from "@/lib/packages";
import { HP_TRIPS } from "@/lib/vendors/holidays-planners";
import { RAW_TRIPS, siteSlug, tripContent } from "@/lib/vendors/kisse-kahani";
import { packageFromContent, tourFromContent } from "@/lib/trip-model";
import { reworded } from "@/lib/wording";
import { areasIn, guidesFor, similarTrips, tripsForPost, tripTopic } from "./related";

const group = [...groupTours, ...RAW_TRIPS.map((raw) => tourFromContent(siteSlug(raw), reworded(siteSlug(raw), tripContent(raw)) ?? tripContent(raw)))];
const custom = [...HP_TRIPS.filter((t) => t.publish).map((t) => packageFromContent(t.slug, reworded(t.slug, t.content) ?? t.content)), ...packages];
const all = [...group, ...custom];
const by = (slug) => all.find((t) => t.slug === slug);
const slugs = (list) => list.map((t) => t.slug);

describe("trips that belong together", () => {
  it("offers Himachal and never Kerala or the Andamans next to Spiti", () => {
    const near = similarTrips(by("spiti-valley-circuit"), custom, { limit: 6 });
    expect(near.length).toBeGreaterThan(3);
    for (const t of near) expect(tripTopic(t).main).toContain("spiti");
    for (const t of similarTrips(by("spiti-valley-circuit"), group)) expect([...tripTopic(t).states]).toContain("himachal");
  });

  it("keeps a honeymoon with other honeymoons in the same place", () => {
    const near = slugs(similarTrips(by("kashmir-honeymoon-escape"), custom));
    for (const slug of near) expect(slug).toMatch(/kashmir.*honeymoon|honeymoon.*kashmir/);
  });

  it("does not match a trip on the city it starts from", () => {
    expect(areasIn("Udaipur and Mount Abu from Delhi")).toEqual(["udaipur"]);
    expect(slugs(similarTrips(by("ladakh-high-passes"), custom)).every((s) => /ladakh|leh|chadar/.test(s))).toBe(true);
  });

  it("compares a trip abroad with other trips abroad, never with a hill weekend", () => {
    const near = similarTrips(by("vietnam-north-to-south"), group);
    expect(near.length).toBeGreaterThan(0);
    for (const t of near) expect(t.region).toBe("International");
    expect(similarTrips(by("maldives-overwater"), custom)[0].slug).toBe("mauritius-beaches");
  });

  it("joins guides and trips both ways", () => {
    const guide = { slug: "g", title: "What a Spiti trip costs", about: ["spiti"], trips: ["spiti-valley-circuit"] };
    const other = { slug: "k", title: "Kerala honeymoon: backwaters or hills?", tags: [] };
    expect(slugs(guidesFor(by("spiti-valley-tour-package-from-delhi"), [other, guide]))).toEqual(["g"]);
    const trips = tripsForPost(guide, all);
    expect(trips[0].slug).toBe("spiti-valley-circuit");
    for (const t of trips) expect(tripTopic(t).main).toContain("spiti");
  });
});
