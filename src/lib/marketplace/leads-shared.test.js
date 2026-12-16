import { describe, expect, it } from "vitest";
import {
  LEAD_DEFAULTS,
  listingFacts,
  matchesFilters,
  normalizeLeadSettings,
  spendValuePaise,
  verifyMessage,
} from "./leads-shared";

describe("lead settings", () => {
  it("keeps the defaults when nothing is saved, with no pack prices", () => {
    const s = normalizeLeadSettings({});
    expect(s.packs.map((p) => p.leads)).toEqual([50, 100, 200]);
    expect(s.packs.every((p) => p.price === null)).toBe(true);
    expect(s.maxBuyers).toBe(LEAD_DEFAULTS.maxBuyers);
    expect(s.badLeadHours).toBe(48);
    expect(s.verifyRequired).toBe(true);
  });

  it("takes saved prices and drops nonsense", () => {
    const s = normalizeLeadSettings({ packs: [{ leads: 100, price: "9000" }, { leads: 200, price: -5 }], maxBuyers: 40 });
    expect(s.packs.find((p) => p.leads === 100).price).toBe(9000);
    expect(s.packs.find((p) => p.leads === 200).price).toBe(null);
    expect(s.maxBuyers).toBe(3);
  });
});

describe("listing facts", () => {
  it("reads month, people, budget band and trip type from the lead", () => {
    const f = listingFacts({ departureDate: "2027-02-10", adults: 2, budgetAmount: 30000, source: "trip-chat" });
    expect(f).toMatchObject({ travelMonth: "2027-02", groupSize: 2, budgetBand: "comfortable", tripType: "couple", source: "trip-chat" });
  });

  it("calls it a family trip when there are children", () => {
    expect(listingFacts({ adults: 2, children: [{ age: 6 }] }).tripType).toBe("family");
  });
});

describe("market filters", () => {
  const listing = {
    destination: "Spiti",
    request: "Six friends, 7 days",
    travelMonth: "2027-06",
    groupSize: 6,
    budgetBand: "shoestring",
    tripType: "friends",
    source: "meta-ads",
    createdAt: "2026-12-15T10:00:00Z",
  };
  const now = new Date("2026-12-16T10:00:00Z").getTime();

  it("matches with no filters and with every filter that fits", () => {
    expect(matchesFilters(listing, {}, now)).toBe(true);
    expect(
      matchesFilters(listing, { q: "spiti", month: "2027-06", budget: "shoestring", type: "friends", source: "meta-ads", minPeople: "4", fresh: "3" }, now)
    ).toBe(true);
  });

  it("drops a lead that misses any one filter", () => {
    expect(matchesFilters(listing, { month: "2027-05" }, now)).toBe(false);
    expect(matchesFilters(listing, { minPeople: "8" }, now)).toBe(false);
    expect(matchesFilters(listing, { fresh: "1" }, new Date("2026-12-17T12:00:00Z").getTime())).toBe(false);
  });
});

describe("credit value", () => {
  it("spends at the average and takes exactly what is left on the last credit", () => {
    expect(spendValuePaise({ balanceCredits: 50, valuePaise: 500000 }, 1)).toBe(10000);
    expect(spendValuePaise({ balanceCredits: 3, valuePaise: 1000 }, 1)).toBe(333);
    expect(spendValuePaise({ balanceCredits: 1, valuePaise: 334 }, 1)).toBe(334);
  });
});

it("writes a check message with no contact details in it", () => {
  expect(verifyMessage({ name: "Asha Rao", destination: "Spiti" })).toMatch(/^Hi Asha, this is YaadiGo\. .*Spiti/);
});

describe("corporate enquiries", () => {
  it("stay with the team unless selling them is turned on", async () => {
    const { isCorporate, normalizeLeadSettings } = await import("./leads-shared");
    expect(isCorporate({ source: "corporate-mice" })).toBe(true);
    expect(isCorporate({ source: "trip-chat" })).toBe(false);
    expect(normalizeLeadSettings({}).sellCorporate).toBe(false);
    expect(normalizeLeadSettings({ sellCorporate: true }).sellCorporate).toBe(true);
  });
});
