import { describe, it, expect, vi } from "vitest";
import {
  addDayAfter,
  dayLabel,
  exactDays,
  moveDayUp,
  nearestFirst,
  planDays,
  rankTrips,
  removeDay,
  tripForQuote,
  uncovered,
  websitePriceLine,
} from "./quote-trips";
import { priceQuotation } from "./quotations";
import { media } from "@/lib/media";
import { groupTours } from "@/lib/tours";
import { packages } from "@/lib/packages";
import hp from "../../../content/vendors/holidays-planners/trips.json";

vi.mock("server-only", () => ({}));

const hpTrip = (slug) => {
  const { content } = hp.trips.find((t) => t.slug === slug);
  return { ...content, slug, outline: content.days, heroNote: content.summary };
};

describe("a published trip as the start of a quotation", () => {
  it("brings the days, cover and inclusions of a group trip", () => {
    const tour = groupTours.find((t) => t.slug === "kashmir-valley-escape");
    const q = tripForQuote(tour, "group", media);
    expect(q.days).toHaveLength(7);
    expect(q.missing).toEqual([]);
    expect(q.cover.id).toBe("kashmir-valley-escape");
    expect(q.inclusions).toEqual(tour.inclusions);
  });

  it("keeps a customised trip's day ranges as ranges", () => {
    const q = tripForQuote(packages.find((p) => p.slug === "kerala-honeymoon-trail"), "customized", media);
    expect(q.days.map(dayLabel)).toEqual(["1", "2–3", "4", "5–6", "7–8"]);
    expect(q.durationDays).toBe(8);
    expect(q.missing).toEqual([]);
  });

  it("leaves unwritten days out and says which they are", () => {
    for (const slug of ["kerala-backpacking-adventure", "goa-family-delight-deluxe-tour"]) {
      const q = tripForQuote(hpTrip(slug), "customized", media);
      expect(q.days).toEqual([]);
      expect(q.missing).toEqual([1, 2, 3, 4, 5]);
    }
    expect(tripForQuote(hpTrip("perfect-family-break-dalhousie-delight-a-4-day-himalayan-escape"), "customized", media).missing).toEqual([1, 2, 3, 4]);
    expect(tripForQuote(hpTrip("kashmir-honeymoon-escape"), "customized", media).missing).toEqual([8]);
  });

  it("drops nothing that a trip really wrote", () => {
    // Three Spiti trips end on an empty "Day 8: New Activity" slot.
    for (const { slug, content } of hp.trips) {
      const said = content.days.filter((d) => d.detail.length > 40);
      expect(planDays({ outline: content.days }).length, slug).toBeGreaterThanOrEqual(said.length);
      if (said.length) expect(planDays({ outline: content.days }).some((d) => /new activity|^day \d+$/i.test(d.title)), slug).toBe(false);
    }
    for (const t of groupTours) expect(planDays(t).length, t.slug).toBe(t.itinerary.length);
    for (const p of packages) expect(planDays(p).length, p.slug).toBe(p.outline.length);
  });

  it("puts a photo on a day only when the photo names that place, and never twice", () => {
    for (const [kind, list] of [["group", groupTours], ["customized", packages], ["customized", hp.trips.map((t) => hpTrip(t.slug))]]) {
      for (const trip of list) {
        const q = tripForQuote(trip, kind, media);
        const used = q.days.map((d) => d.imageId).filter(Boolean);
        expect(new Set([q.cover?.id, ...used]).size, trip.slug).toBe(used.length + 1);
        for (const d of q.days.filter((x) => x.imageId)) {
          const place = media.find((m) => m.id === d.imageId).title.toLowerCase().split(/[^a-z]+/);
          expect(place.some((w) => w.length > 2 && d.title.toLowerCase().includes(w)), `${trip.slug}: ${d.title} / ${place}`).toBe(true);
        }
      }
    }
  });

  it("brings the rest of a trip's own set of photos", () => {
    const q = tripForQuote({ slug: "chakrata", title: "Chakrata", duration: "2N / 3D", coverImageId: "kk-chakrata-01", itinerary: [] }, "group", media);
    expect(q.photos.map((p) => p.id)).toEqual(["kk-chakrata-02", "kk-chakrata-03"]);
    expect(tripForQuote(hpTrip("kashmir-honeymoon-escape"), "customized", media).photos).toEqual([]);
  });

  it("starts the price so that the total is the website's, GST included", () => {
    const line = websitePriceLine({ title: "Kashmir", price: 27000 }, 5);
    const { total } = priceQuotation({ lines: [line], travellers: 2, taxPercent: 5 });
    expect(Math.abs(total - 54000)).toBeLessThanOrEqual(2);
    expect(line.confidence).toBe("estimate");
    expect(websitePriceLine({ title: "No price", price: 0 })).toBeNull();
  });

  it("comes to the price agreed, for any number of people", () => {
    for (const each of [9999, 20000, 24900, 31001]) {
      for (const travellers of [1, 2, 3, 5, 7, 12]) {
        const line = websitePriceLine({ title: "Kashmir", price: each }, 5, travellers);
        const { total, perPerson } = priceQuotation({ lines: [line], travellers, taxPercent: 5 });
        expect(Math.round(total)).toBe(each * travellers);
        expect(perPerson).toBe(each);
      }
    }
    const pair = priceQuotation({ lines: [websitePriceLine({ title: "K", price: 24900 }, 5, 2)], travellers: 2, taxPercent: 5 });
    expect(pair.total).toBe(49800);
  });

  it("reads lengths, and does not call a range a length", () => {
    expect([exactDays("6N / 7D"), exactDays("5 days"), exactDays("6–8 days")]).toEqual([7, 5, null]);
  });
});

describe("finding a trip for a place", () => {
  const all = [...groupTours.map((trip) => ({ kind: "group", trip })), ...packages.map((trip) => ({ kind: "customized", trip }))];
  it("finds trips that go there, closest first", () => {
    expect(rankTrips(all, "Gulmarg").map((e) => e.trip.slug).sort()).toEqual(["kashmir-family-week", "kashmir-valley-escape"]);
    expect(rankTrips(all, "honeymoon in kerala")[0].trip.slug).toMatch(/kerala/);
  });
  it("offers nothing for a place we do not sell", () => {
    expect(rankTrips(all, "Iceland")).toEqual([]);
    expect(rankTrips(all, "beach trip")).toEqual([]);
    expect(rankTrips(all, "")).toEqual([]);
  });
  it("puts photos of the place first and says so", () => {
    const items = media.map((m) => ({ ...m, builtin: true }));
    expect(nearestFirst(items, "Udaipur")[0]).toMatchObject({ near: true });
    expect(nearestFirst(items, "Iceland")[0].near).toBeUndefined();
  });
});

describe("changing the plan for one customer", () => {
  const days = [{ day: 1, title: "A" }, { day: 2, to: 3, title: "B" }, { day: 4, title: "C" }];
  const shape = (list) => list.map((d) => `${dayLabel(d)}${d.title}`).join(" ");
  it("renumbers when a day goes, comes or moves", () => {
    expect(shape(removeDay(days, 1))).toBe("1A 2C");
    expect(shape(addDayAfter(days, 0))).toBe("1A 2 3–4B 5C");
    expect(shape(addDayAfter(days, 2))).toBe("1A 2–3B 4C 5");
    expect(shape(addDayAfter([], -1))).toBe("1");
    expect(shape(moveDayUp(days, 1))).toBe("1–2B 3A 4C");
  });
  it("fills a gap without pushing later days", () => {
    expect(shape(addDayAfter([{ day: 1, title: "A" }, { day: 3, title: "C" }], 0))).toBe("1A 2 3C");
    expect(uncovered(days, 6)).toEqual([5, 6]);
  });
});
