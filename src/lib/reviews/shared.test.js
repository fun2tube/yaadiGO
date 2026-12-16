import { describe, expect, it } from "vitest";
import { cleanReview, publicName, ratingSummary, tripEnded } from "./shared";

describe("reviews", () => {
  it("shows a first name and initial only", () => {
    expect(publicName("riya kumari sharma")).toBe("riya S.");
    expect(publicName("")).toBe("A traveller");
  });
  it("needs stars and words, and no links", () => {
    expect(cleanReview({ rating: 0, text: "Lovely trip overall" }).error).toBeTruthy();
    expect(cleanReview({ rating: 5, text: "ok" }).error).toBeTruthy();
    expect(cleanReview({ rating: 5, text: "Great, see www.x.com for photos" }).error).toBeTruthy();
    expect(cleanReview({ rating: 4, text: "  Great   group and food  " }).review).toEqual({ rating: 4, text: "Great group and food" });
  });
  it("opens only after the trip ends and counts approved ones", () => {
    expect(tripEnded({ end: "2026-12-15" }, Date.parse("2026-12-16T06:00:00Z"))).toBe(true);
    expect(tripEnded({ end: "2026-12-16" }, Date.parse("2026-12-16T06:00:00Z"))).toBe(false);
    expect(ratingSummary([{ status: "approved", rating: 5 }, { status: "approved", rating: 4 }, { status: "pending", rating: 1 }])).toEqual({ average: 4.5, count: 2 });
    expect(ratingSummary([{ status: "pending", rating: 5 }])).toBeNull();
  });
});
