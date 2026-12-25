import { describe, expect, it } from "vitest";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { CONTACT, whatsappLink } from "@/lib/site";
import { DEFAULT_SITE_SETTINGS, contactFrom, isRetiredNumber, mergeSiteSettings } from "@/lib/site-settings-shared";

/**
 * Pankaj, 25 Dec 2026: "use 7373734779 and 7373734778 number only everywhere
 * whether in quotation or website contact details". A private mobile had been
 * shown as the main line.
 */
const OFFICIAL = ["7373734778", "7373734779"];
const last10 = (v) => String(v).replace(/\D/g, "").slice(-10);

describe("the numbers YaadiGo shows", () => {
  it("are the two official ones, WhatsApp on the verified one", () => {
    const c = contactFrom(DEFAULT_SITE_SETTINGS);
    for (const n of [CONTACT.phone, CONTACT.phoneHref, CONTACT.phone2, CONTACT.phone2Href, c.phone, c.phoneHref, c.phone2, c.phone2Href]) expect(OFFICIAL).toContain(last10(n));
    expect([last10(CONTACT.phone), last10(CONTACT.phone2)].sort()).toEqual(OFFICIAL);
    expect(CONTACT.whatsapp).toBe("917373734778");
    expect(c.whatsapp).toBe("917373734778");
    expect(whatsappLink("hi")).toMatch(/^https:\/\/wa\.me\/917373734778\?/);
  });

  it("a settings save from before keeps showing both", () => {
    const c = contactFrom(mergeSiteSettings({ business: { phone: "", phone2: "+91 73737 34778", whatsapp: "917373734778" } }));
    expect([last10(c.phone), last10(c.phone2)].sort()).toEqual(OFFICIAL);
  });

  it("the private number is in no file, however it is written", () => {
    const files = execFileSync("git", ["ls-files", "-z", "--cached", "--others", "--exclude-standard"], { encoding: "utf8", maxBuffer: 32e6 })
      .split("\0")
      .filter((f) => /\.(m?jsx?|tsx?|json|md|txt|html|css|svg|ya?ml|sh|sql|xml|webmanifest)$/.test(f) && f !== "package-lock.json");
    expect(files.length).toBeGreaterThan(200);
    const found = files.filter((f) => {
      let text;
      try {
        text = readFileSync(f, "utf8");
      } catch {
        return false; // deleted, not committed yet
      }
      return (text.match(/\+?\d(?:[ ().-]{0,2}\d){9,14}/g) ?? []).some((n) => {
        const digits = n.replace(/\D/g, "");
        for (let i = 0; i + 10 <= digits.length; i += 1) if (isRetiredNumber(digits.slice(i, i + 10))) return true;
        return false;
      });
    });
    expect(found).toEqual([]);
  });
});
