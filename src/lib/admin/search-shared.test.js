import { describe, it, expect } from "vitest";
import { matchScore, rankMatches } from "@/lib/admin/search-shared";

describe("matchScore", () => {
  it("needs every word of the query", () => {
    expect(matchScore("chopta winter", ["Chopta Tungnath", "Uttarakhand"])).toBe(0);
    expect(matchScore("chopta uttar", ["Chopta Tungnath", "Uttarakhand"])).toBeGreaterThan(0);
  });

  it("ranks a field that starts with the query above one that only contains it", () => {
    expect(matchScore("chop", ["Chopta"])).toBeGreaterThan(matchScore("chop", ["Mocha Chopper"]));
    expect(matchScore("chop", ["Mocha Chopper"])).toBeGreaterThan(matchScore("hop", ["Mocha Chopper"]));
  });

  it("finds a phone number however it was typed, or by its last four digits", () => {
    expect(matchScore("98765 43210", ["Riya", "+91-98765-43210"])).toBe(100);
    expect(matchScore("+919876543210", ["Riya", "9876543210"])).toBe(100);
    expect(matchScore("3210", ["Riya", "9876543210"])).toBe(100);
  });

  it("ignores accents and case", () => {
    expect(matchScore("jose", ["José Álvarez"])).toBeGreaterThan(0);
  });

  it("does not choke on characters that mean something in a pattern", () => {
    expect(matchScore("yg-24(", ["YG-24(1)"])).toBeGreaterThan(0);
  });
});

describe("rankMatches", () => {
  it("drops misses and puts the best match first", () => {
    const trips = [{ t: "Mocha Chopper Tour" }, { t: "Kasol" }, { t: "Chopta Tungnath" }];
    expect(rankMatches("chop", trips, (r) => [r.t]).map((r) => r.t)).toEqual(["Chopta Tungnath", "Mocha Chopper Tour"]);
  });
});
