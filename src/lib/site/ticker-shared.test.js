import { describe, expect, it } from "vitest";
import { agoLabel, pickupCity, tickerLines } from "./ticker-shared";

const row = (over = {}) => ({ name: "Riya Sharma", tripTitle: "Kasol Weekend", travellers: 3, pickup: "Delhi (Majnu ka Tilla)", createdAt: "2026-12-16T08:00:00Z", tripSlug: "kasol", ...over });

describe("bookings ticker", () => {
  it("stays hidden when off or below the minimum", () => {
    expect(tickerLines([row()], { on: false, minBookings: 1 })).toBeNull();
    expect(tickerLines([row(), row()], { on: true, minBookings: 3 })).toBeNull();
  });

  it("says Someone unless first names are switched on", () => {
    const [line] = tickerLines([row()], { on: true, minBookings: 1 });
    expect(line.text).toBe("Someone from Delhi booked Kasol Weekend for 3");
    const [named] = tickerLines([row()], { on: true, minBookings: 1, showFirstNames: true });
    expect(named.text).toBe("Riya from Delhi booked Kasol Weekend for 3");
  });

  it("drops odd pickups and labels time", () => {
    expect(pickupCity("http://x.y")).toBe("");
    expect(agoLabel("2026-12-16T08:00:00Z", Date.parse("2026-12-16T11:00:00Z"))).toBe("3 hours ago");
  });
});
