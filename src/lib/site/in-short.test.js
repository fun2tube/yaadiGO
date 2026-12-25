import { describe, expect, it } from "vitest";
import { customisedAnswer, customisedFacts, groupAnswer, plainDuration, searchDescription } from "./in-short";
import { oldAddressTarget } from "./old-addresses";

const pkg = {
  title: "Winter Spiti from Delhi, 7 Days",
  duration: "6N / 7D",
  fromPrice: 18500,
  bestTime: "December to March, for snow",
  knowBefore: ["Starts from Delhi and ends in Delhi."],
};

describe("the short answer on a trip page", () => {
  it("says price, length, start and season in plain sentences", () => {
    expect(customisedAnswer(pkg)).toBe(
      "Winter Spiti from Delhi takes 7 days and 6 nights and starts and ends in Delhi. It costs from ₹18,500 per person. The final price depends on your dates, hotels and group size. Best time to go: December to March, for snow."
    );
  });

  it("leaves out what is not stored", () => {
    const bare = { title: "Somewhere", duration: "5–7 days", fromPrice: 0, bestTime: "", knowBefore: [] };
    expect(customisedAnswer(bare)).toBe("Somewhere takes 5–7 days.");
    expect(customisedFacts(bare).map((f) => f.label)).toEqual(["Length"]);
    expect(groupAnswer({ title: "New trip", duration: "1N / 2D", pickups: [], price: 0, departureCount: 0 })).toBe(
      "New trip is a group trip on fixed dates. It takes 2 days and 1 night."
    );
  });

  it("cuts a search description at a whole word", () => {
    const text = searchDescription("7 days from ₹18,500 per person.", "word ".repeat(60));
    expect(text.length).toBeLessThanOrEqual(158);
    expect(text).toMatch(/word…$/);
    expect(plainDuration("1N / 2D")).toBe("2 days and 1 night");
  });
});

describe("addresses of the earlier site", () => {
  const customised = [
    { slug: "dubai-city-and-desert", title: "Dubai, City & Desert", destination: "Dubai · Abu Dhabi", duration: "4–6 days" },
    { slug: "kerala-honeymoon", title: "Kerala for Two", destination: "Munnar", duration: "6–8 days" },
    { slug: "kerala-green", title: "Kerala, 7 Days", destination: "Kerala", duration: "6N / 7D" },
  ];
  it("go to a trip to the same place, or to the list", () => {
    expect(oldAddressTarget("awesome-abu-dhabi-with-yas-island", { customised })).toBe("/customized-tours/dubai-city-and-desert");
    expect(oldAddressTarget("kerala-honeymoon-package", { customised })).toBe("/customized-tours/kerala-honeymoon");
    expect(oldAddressTarget("best-of-kerala-7-days", { customised })).toBe("/customized-tours/kerala-green");
    expect(oldAddressTarget("%E0%A4%A", { customised })).toBe("/customized-tours");
    expect(oldAddressTarget("something-else", { customised })).toBe("/customized-tours");
  });
});
