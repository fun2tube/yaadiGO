import { describe, expect, it } from "vitest";
import { durationDays, filterPackages, placeOf } from "./package-filters";

describe("customised trip filters", () => {
  it("reads days from the ways durations are written", () => {
    expect(durationDays("4N / 5D")).toBe(5);
    expect(durationDays("5–7 days")).toBe(5);
    expect(durationDays("6 Days")).toBe(6);
    expect(durationDays("3 Nights")).toBe(4);
    expect(durationDays("")).toBeNull();
  });

  it("filters by place, length, budget and theme together", () => {
    const list = [
      { slug: "a", destination: "Shimla · Manali", duration: "5N / 6D", fromPrice: 18000, theme: "Mountains", idealFor: [] },
      { slug: "b", destination: "Shimla", duration: "2N / 3D", fromPrice: 9000, theme: "Mountains", idealFor: [] },
      { slug: "c", destination: "Goa", duration: "4N / 5D", fromPrice: 25000, theme: "Beaches", idealFor: [] },
    ];
    expect(placeOf(list[0])).toBe("Shimla");
    expect(filterPackages(list, { where: "Shimla" }).map((p) => p.slug)).toEqual(["a", "b"]);
    expect(filterPackages(list, { where: "Shimla", days: "week", budget: "15-30" }).map((p) => p.slug)).toEqual(["a"]);
    expect(filterPackages(list, { theme: "Beaches" }).map((p) => p.slug)).toEqual(["c"]);
  });
});
