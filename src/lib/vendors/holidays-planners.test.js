import { describe, it, expect } from "vitest";
import { HP_TRIPS, hpRecord } from "./holidays-planners";
import { publishProblems } from "@/lib/trip-model";
import { getImage } from "@/lib/media";
import mediaList from "../../../content/vendors/holidays-planners/media.json";

describe("Holidays Planners trips", () => {
  it("are customised trips with unique slugs, and every published one passes the publish checks", () => {
    expect(HP_TRIPS.length).toBeGreaterThan(70);
    expect(new Set(HP_TRIPS.map((t) => t.slug)).size).toBe(HP_TRIPS.length);
    for (const t of HP_TRIPS.filter((x) => x.publish)) {
      expect(publishProblems("customized", t.content)).toEqual([]);
      expect(hpRecord(t)).toMatchObject({ kind: "customized", status: "published", source: "vendor", draft: null });
    }
  });

  it("names no other company and keeps photos on the partner's uploads", () => {
    const text = JSON.stringify(HP_TRIPS);
    expect(text).not.toMatch(/thrillophilia|https?:\/\/|www\./i);
    for (const m of mediaList) expect(m.src).toMatch(/^https:\/\/be\.yaadigo\.com\/uploads\//);
    for (const t of HP_TRIPS) if (t.content.coverImageId) expect(getImage(t.content.coverImageId)).not.toBeNull();
  });

  it("a trip with no price waits as a draft", () => {
    const unpriced = HP_TRIPS.find((t) => !t.publish);
    expect(hpRecord(unpriced)).toMatchObject({ status: "draft", live: null });
  });
});
