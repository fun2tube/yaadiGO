import { describe, expect, it } from "vitest";
import { departureStatement, inr, releaseSettings, trancheState } from "./ledger-shared";

const departure = { start: "2027-01-10", end: "2027-01-14" };
const rates = { commissionGstBps: 1800, gstTcsBps: null };
const booking = (over = {}) => ({
  id: "b1",
  reference: "YG-1",
  name: "Asha",
  travellers: 2,
  status: "part-paid",
  total: 20000,
  advance: 4000,
  collected: 4000,
  commissionBps: 1500,
  ...over,
});

describe("departureStatement", () => {
  it("keeps the booking amount until after the trip", () => {
    const s = departureStatement({ departure, bookings: [booking()], rates, gstStatus: "registered", today: "2027-01-01" });
    // ₹4,000 in; 15% = ₹600; 18% GST on it = ₹108.
    expect(s.collected).toBe(400000);
    expect(s.deductions).toBe(70800);
    expect(s.payout).toBe(329200);
    const [before, after] = s.tranches;
    expect(before.paise).toBe(0);
    expect(after.paise).toBe(329200);
    expect(after.dueOn).toBe("2027-01-16");
    expect(after.due).toBe(false);
  });

  it("sends balances before the trip, less YaadiGo's share", () => {
    const s = departureStatement({ departure, bookings: [booking({ collected: 20000, status: "paid" })], rates, gstStatus: "registered", today: "2027-01-08" });
    // ₹20,000 in; commission ₹3,000 + GST ₹540; booking amount ₹4,000 held.
    const [before, after] = s.tranches;
    expect(before.paise).toBe(1600000 - 354000);
    expect(after.paise).toBe(400000);
    expect(before.dueOn).toBe("2027-01-08");
    expect(before.due).toBe(true);
    expect(before.paise + after.paise).toBe(s.payout);
  });

  it("takes what is already paid off what is owed", () => {
    const s = departureStatement({
      departure,
      bookings: [booking({ collected: 20000, status: "paid" })],
      rates,
      gstStatus: "registered",
      paidOut: { before: 1000000 },
      today: "2027-01-09",
    });
    expect(s.tranches[0].owed).toBe(1246000 - 1000000);
  });

  it("charges each booking at its own commission", () => {
    const s = departureStatement({
      departure,
      bookings: [booking(), booking({ id: "b2", commissionBps: 2000 })],
      rates: { commissionGstBps: 0 },
      gstStatus: "registered",
    });
    expect(s.lines.find((l) => l.kind === "commission").paise).toBe(-(60000 + 80000));
  });

  it("leaves out requests and cancellations that never took money", () => {
    const s = departureStatement({ departure, bookings: [booking({ status: "requested", collected: 0 })], rates, gstStatus: "registered" });
    expect(s.travellers).toBe(0);
  });

  it("leaves out cancelled bookings that never took money", () => {
    const s = departureStatement({ departure, bookings: [booking({ status: "cancelled", collected: 0 })], rates, gstStatus: "registered" });
    expect(s.rows).toHaveLength(0);
    expect(s.payout).toBe(0);
  });

  it("says what is missing instead of guessing a rate", () => {
    const s = departureStatement({ departure, bookings: [booking()], rates: {}, gstStatus: "unknown" });
    expect(s.missing.sort()).toEqual(["agentGst", "commissionGstRate"]);
  });
});

describe("releaseSettings", () => {
  it("defaults to two days each way and ignores nonsense", () => {
    expect(releaseSettings({})).toEqual({ balanceDaysBefore: 2, heldDaysAfter: 2 });
    expect(releaseSettings({ YAADIGO_BALANCE_RELEASE_DAYS_BEFORE: "5", YAADIGO_HELD_RELEASE_DAYS_AFTER: "x" })).toEqual({
      balanceDaysBefore: 5,
      heldDaysAfter: 2,
    });
  });
});

describe("inr and trancheState", () => {
  it("shows paise as rupees", () => {
    expect(inr(1246000)).toBe("₹12,460");
    expect(inr(10850)).toBe("₹108.50");
    expect(inr(-5000)).toBe("−₹50");
  });

  it("names where a part stands", () => {
    const t = { paise: 100, paid: 0, owed: 100, dueOn: "2027-01-08", due: false };
    expect(trancheState(t, "2027-01-01").word).toBe("Upcoming");
    expect(trancheState({ ...t, due: true }, "2027-01-08").word).toBe("Due now");
    expect(trancheState({ ...t, due: true }, "2027-01-09").word).toBe("Late");
    expect(trancheState({ ...t, paid: 100, owed: 0 }, "2027-01-09").word).toBe("Paid");
    expect(trancheState({ ...t, paise: 0, owed: 0 }).word).toBe("Nothing yet");
  });
});
