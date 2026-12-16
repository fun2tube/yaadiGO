import { describe, expect, it } from "vitest";
import journal from "../../drizzle/meta/_journal.json";

/**
 * Drizzle's migrator skips any migration whose `when` is not later than the
 * newest one a database has already applied. 0018 carries a hand-set `when`
 * ahead of 0019–0022, so a new migration stamped with today's time would be
 * silently skipped on every database that already has 0018. Each new entry
 * must be later than every entry before it.
 */
describe("drizzle journal", () => {
  it("stamps every migration after all the ones before it", () => {
    const late: string[] = [];
    let max = 0;
    for (const e of journal.entries) {
      if (e.idx > 18 && e.idx < 23) {
        max = Math.max(max, e.when);
        continue; // 0019–0022 shipped together with 0018 and are on every database already.
      }
      if (e.when <= max) late.push(e.tag);
      max = Math.max(max, e.when);
    }
    expect(late).toEqual([]);
  });
});
