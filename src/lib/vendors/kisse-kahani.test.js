import { describe, expect, it } from "vitest";
import { getImage } from "@/lib/media";
import { publishProblems } from "@/lib/trip-model";
import { RAW_TRIPS, KK_WEEKS_AHEAD, missingBatches, pricesOf, siteSlug, tripContent, withGstIncluded, upcomingFridays } from "./kisse-kahani";

describe("Kisse Kahani trips", () => {
  it("turns all six brochures into publishable trips with their printed prices", () => {
    expect(RAW_TRIPS).toHaveLength(6);
    for (const raw of RAW_TRIPS) {
      const content = tripContent(raw);
      expect(publishProblems("group", content)).toEqual([]);
      expect(getImage(content.coverImageId)).not.toBeNull();
      const prices = pricesOf(raw);
      const base = Math.min(...Object.values(prices));
      for (const s of content.sharing) expect(base + s.delta).toBe(prices[s.id]);
    }
  });

  it("sets the booking amount to the 15% fee on the dearest price, rounded up to ₹100", () => {
    const chakrata = RAW_TRIPS.find((r) => r.slug === "chakrata");
    expect(tripContent(chakrata).advanceAmount).toBe(900); // 15% of 5,999
    const udaipur = RAW_TRIPS.find((r) => r.slug === "udaipur-mount-abu");
    expect(tripContent(udaipur).advanceAmount).toBe(1300); // 15% of 8,499
  });

  it("offers every Friday ahead and never adds a Friday that already has a batch", () => {
    expect(upcomingFridays("2026-12-18", 3)).toEqual(["2026-12-25", "2027-01-01", "2027-01-08"]);
    const chakrata = RAW_TRIPS.find((r) => r.slug === "chakrata");
    const fresh = missingBatches(chakrata, [], "2026-12-18");
    expect(fresh).toHaveLength(KK_WEEKS_AHEAD);
    expect(fresh[0]).toMatchObject({ id: `${siteSlug(chakrata)}-2026-12-25`, start: "2026-12-25", end: "2026-12-28", price: 4999 });
    const again = missingBatches(chakrata, fresh.slice(0, 2), "2026-12-18");
    expect(again.map((d) => d.start)).not.toContain("2026-12-25");
    expect(again).toHaveLength(KK_WEEKS_AHEAD - 2);
  });
});

describe("GST is inside the price", () => {
  it("no trip tells the traveller GST is extra", () => {
    for (const raw of RAW_TRIPS) {
      const text = JSON.stringify(tripContent(raw));
      expect(text).not.toMatch(/GST \(extra\)|do not include 5% GST/);
      expect(text).toContain("include GST");
    }
  });

  it("fixes a saved trip once and keeps the admin's other edits", () => {
    const saved = {
      title: "Edited title",
      exclusions: ["Lunch", "5% GST (extra)"],
      knowBefore: ["Bring a jacket.", "Prices are per person and do not include 5% GST."],
    };
    const fixed = withGstIncluded(saved);
    expect(fixed).toEqual({ title: "Edited title", exclusions: ["Lunch"], knowBefore: ["Bring a jacket.", "Prices are per person and include GST."] });
    expect(withGstIncluded(fixed)).toBe(null);
    expect(withGstIncluded(null)).toBe(null);
  });
});
