import { describe, it, expect } from "vitest";
import { siteManifest, partnerManifest, adminManifest } from "./manifests";

describe("app manifests", () => {
  it("give each app its own id and keeps start and shortcuts inside its scope", () => {
    const all = [siteManifest({ name: "YaadiGo", shortName: "YaadiGo" }), partnerManifest(), adminManifest()];
    expect(new Set(all.map((m) => m.id)).size).toBe(3);
    for (const m of all) {
      expect(m.start_url.startsWith(m.scope)).toBe(true);
      for (const s of m.shortcuts) expect(s.url.startsWith(m.scope)).toBe(true);
      expect(m.icons.map((i) => i.sizes)).toEqual(["192x192", "512x512"]);
    }
  });
});
