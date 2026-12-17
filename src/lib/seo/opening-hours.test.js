import { describe, it, expect } from "vitest";
import { openingHoursSchema } from "./opening-hours";

describe("openingHoursSchema", () => {
  it("reads day ranges and single days", () => {
    expect(openingHoursSchema("Mon-Sat 09:00-18:30; Sun 10:00-14:00")).toEqual([
      { "@type": "OpeningHoursSpecification", dayOfWeek: ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"], opens: "09:00", closes: "18:30" },
      { "@type": "OpeningHoursSpecification", dayOfWeek: ["Sunday"], opens: "10:00", closes: "14:00" },
    ]);
  });
  it("leaves out what it can't read", () => {
    expect(openingHoursSchema("")).toBeNull();
    expect(openingHoursSchema("Weekdays, office hours")).toBeNull();
  });
});
