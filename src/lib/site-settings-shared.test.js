import { describe, expect, it } from "vitest";
import { cleanSiteSettings, contactFrom, mergeSiteSettings, socialLinks } from "./site-settings-shared";

const base = mergeSiteSettings(null);

describe("site settings", () => {
  it("accepts the coded defaults as they are", () => {
    expect(cleanSiteSettings(base).error).toBeUndefined();
  });

  it("only takes profile links on the right network", () => {
    expect(cleanSiteSettings({ ...base, social: { instagram: "https://evil.example/yaadigo" } }).error).toMatch(/Instagram/);
    const { settings } = cleanSiteSettings({ ...base, social: { instagram: "https://www.instagram.com/yaadigo" } });
    expect(socialLinks(settings).map((s) => s.key)).toEqual(["instagram"]);
  });

  it("checks GSTIN, PIN and GA4 formats", () => {
    expect(cleanSiteSettings({ ...base, business: { ...base.business, gstin: "123" } }).error).toMatch(/GSTIN/);
    expect(cleanSiteSettings({ ...base, business: { ...base.business, postalCode: "1100" } }).error).toMatch(/PIN/);
    expect(cleanSiteSettings({ ...base, seo: { ga4Id: "UA-123" } }).error).toMatch(/G-/);
  });

  it("keeps only the code from a pasted verification meta tag", () => {
    const { settings } = cleanSiteSettings({ ...base, seo: { googleVerification: '<meta name="google-site-verification" content="abc_123-XYZ" />' } });
    expect(settings.seo.googleVerification).toBe("abc_123-XYZ");
  });

  it("won't show a partner logo without the image and its proof", () => {
    expect(cleanSiteSettings({ ...base, logos: [{ name: "MSME", on: true }] }).error).toMatch(/proves/);
    const { settings } = cleanSiteSettings({ ...base, logos: [{ name: "MSME", on: false }] });
    expect(settings.logos).toEqual([{ name: "MSME", image: "", proof: "", link: "", on: false }]);
  });

  it("ticker is off with a threshold by default", () => {
    expect(base.ticker).toMatchObject({ on: false, minBookings: 5, showFirstNames: false });
  });

  it("builds a dial link from the shown phone", () => {
    expect(contactFrom(base).phoneHref).toBe("+917373734778");
  });
});
