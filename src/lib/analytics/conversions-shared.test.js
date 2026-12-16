import { describe, expect, it } from "vitest";
import { adConsentGiven, googleClickConversion, googleDateTime, normaliseEmail, normalisePhone, refusedIndexes } from "./conversions-shared";

const settings = { googleAdsCustomerId: "1234567890", googleAdsLeadActionId: "111111", googleAdsPurchaseActionId: "222222" };

describe("conversion helpers", () => {
  it("normalises contact details the way Google and Meta match them", () => {
    expect(normaliseEmail(" A.Nita@Gmail.com ")).toBe("anita@gmail.com");
    expect(normaliseEmail("ravi.k@yaadigo.com")).toBe("ravi.k@yaadigo.com");
    expect(normaliseEmail("not an email")).toBe("");
    expect(normalisePhone("98765 43210")).toBe("+919876543210");
    expect(normalisePhone("+91-98765-43210")).toBe("+919876543210");
    expect(normalisePhone("123")).toBe("");
  });

  it("writes Google's date in India time", () => {
    expect(googleDateTime("2026-12-16T10:00:00.000Z")).toBe("2026-12-16 15:30:00+05:30");
  });

  it("builds a click conversion only when it can be sent", () => {
    const row = { key: "purchase-b1", kind: "purchase", clickIds: { gclid: "abc123" }, clickAt: "2026-12-01T00:00:00Z", conversionAt: "2026-12-16T10:00:00Z", value: 2000, emailHash: "e", phoneHash: "p" };
    expect(googleClickConversion(row, settings)).toEqual({
      conversionAction: "customers/1234567890/conversionActions/222222",
      conversionDateTime: "2026-12-16 15:30:00+05:30",
      orderId: "purchase-b1",
      gclid: "abc123",
      conversionValue: 2000,
      currencyCode: "INR",
      userIdentifiers: [{ hashedEmail: "e" }, { hashedPhoneNumber: "p" }],
    });
    // gbraid can't carry contact details.
    expect(googleClickConversion({ ...row, kind: "verified_lead", clickIds: { gbraid: "g1" } }, settings)).not.toHaveProperty("userIdentifiers");
    expect(googleClickConversion({ ...row, clickIds: { fbclid: "f" } }, settings)).toBeNull();
    expect(googleClickConversion({ ...row, clickAt: "2026-08-01T00:00:00Z" }, settings)).toBeNull();
    expect(googleClickConversion(row, { ...settings, googleAdsPurchaseActionId: "" })).toBeNull();
  });

  it("reads which rows Google refused", () => {
    const error = { details: [{ errors: [{ message: "Too old", location: { fieldPathElements: [{ fieldName: "conversions", index: 1 }, { fieldName: "gclid" }] } }] }] };
    expect([...refusedIndexes(error)]).toEqual([[1, "Too old"]]);
    expect(refusedIndexes(undefined).size).toBe(0);
  });
});

describe("adConsentGiven", () => {
  it("goes by the visitor's own answer first, then the visit's", () => {
    expect(adConsentGiven({ cookie: "all" })).toBe(true);
    expect(adConsentGiven({ cookie: "essential", visitConsent: true })).toBe(false);
    expect(adConsentGiven({ visitConsent: true })).toBe(true);
    expect(adConsentGiven({ visitConsent: false })).toBe(false);
    expect(adConsentGiven()).toBe(false);
  });
});
