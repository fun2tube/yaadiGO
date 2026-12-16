import { describe, expect, it } from "vitest";
import { departureStatement, feeRecognitionLines, inr, releaseSettings, trancheFees, trancheState } from "./ledger-shared";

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
  it("keeps the fee from the booking amount and settles the rest after the trip", () => {
    const s = departureStatement({ departure, bookings: [booking()], rates, gstStatus: "registered", today: "2027-01-01" });
    // ₹4,000 paid to YaadiGo; fee 15% of the ₹20,000 trip = ₹3,000, GST ₹540.
    expect(s.collected).toBe(400000);
    expect(s.direct).toBe(1600000);
    expect(s.deductions).toBe(354000);
    const [before, after] = s.tranches;
    expect(before.paise).toBe(0);
    expect(after.paise).toBe(46000);
    expect(after.dueOn).toBe("2027-01-16");
    expect(after.due).toBe(false);
    expect(s.owedByAgent).toBe(0);
    expect(s.rows[0].moneyState).toBe("paid");
  });

  it("moves each booking's money from paid to due to settled", () => {
    const due = departureStatement({ departure, bookings: [booking()], rates, gstStatus: "registered", today: "2027-01-16" });
    expect(due.rows[0].moneyState).toBe("eligible");
    const sent = departureStatement({ departure, bookings: [booking()], rates, gstStatus: "registered", today: "2027-01-16", paidOut: { after: 46000 } });
    expect(sent.rows[0].moneyState).toBe("settled");
  });

  it("sends a booking paid in full before the trip, less YaadiGo's fee", () => {
    const s = departureStatement({ departure, bookings: [booking({ collected: 20000, status: "paid" })], rates, gstStatus: "registered", today: "2027-01-08" });
    const [before, after] = s.tranches;
    expect(before.paise).toBe(2000000 - 354000);
    expect(after.paise).toBe(0);
    expect(s.direct).toBe(0);
    // No cancellation policy on this departure: the default days before.
    expect(before.dueOn).toBe("2027-01-08");
    expect(before.due).toBe(true);
  });

  it("releases full payments once the cancellation policy gives no refund", () => {
    // Flexible: less than 7 days before the start, nothing comes back.
    const s = departureStatement({ departure: { ...departure, policy: "flexible" }, bookings: [booking({ collected: 20000, status: "paid" })], rates, gstStatus: "registered" });
    expect(s.tranches[0].dueOn).toBe("2027-01-04");
    const firm = departureStatement({ departure: { ...departure, policy: "firm" }, bookings: [booking({ collected: 20000, status: "paid" })], rates, gstStatus: "registered" });
    expect(firm.tranches[0].dueOn).toBe("2026-12-27");
  });

  it("charges a fixed fee per booking when the trip has one", () => {
    const s = departureStatement({ departure, bookings: [booking({ commissionFixed: 1500 })], rates: { commissionGstBps: 0 }, gstStatus: "registered" });
    expect(s.lines.find((l) => l.kind === "commission").paise).toBe(-150000);
    expect(s.tranches[1].paise).toBe(250000);
  });

  it("says when the fee is more than the booking amounts held", () => {
    const short = booking({ advance: 2000, collected: 2000 });
    const s = departureStatement({ departure, bookings: [short], rates, gstStatus: "registered" });
    expect(s.owedByAgent).toBe(354000 - 200000);
    expect(s.tranches[1].paise).toBe(0);
    // A full payment on the same date covers the shortfall first.
    const both = departureStatement({ departure, bookings: [short, booking({ id: "b2", collected: 20000, status: "paid" })], rates, gstStatus: "registered" });
    expect(both.owedByAgent).toBe(0);
    expect(both.tranches[0].paise).toBe(1646000 - 154000);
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
    expect(s.tranches[0].owed).toBe(1646000 - 1000000);
  });

  it("charges each booking at its own commission", () => {
    const s = departureStatement({
      departure,
      bookings: [booking(), booking({ id: "b2", commissionBps: 2000 })],
      rates: { commissionGstBps: 0 },
      gstStatus: "registered",
    });
    expect(s.lines.find((l) => l.kind === "commission").paise).toBe(-(300000 + 400000));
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
    expect(trancheState({ ...t, paid: 100, owed: 0 }, "2027-01-09").word).toBe("Settled");
    expect(trancheState({ ...t, paise: 0, owed: 0 }).word).toBe("Nothing yet");
  });
});

describe("fee recognition", () => {
  it("sums a part's fees and posts only what changed", () => {
    const s = departureStatement({ departure, bookings: [booking()], rates, gstStatus: "registered", today: "2027-01-16" });
    const fees = trancheFees(s, "after");
    expect(fees).toEqual({ commission: 300000, commission_gst: 54000, gst_tcs: 0 });
    expect(trancheFees(s, "before")).toEqual({ commission: 0, commission_gst: 0, gst_tcs: 0 });
    expect(feeRecognitionLines(fees)).toEqual([
      { account: "traveller_held", paise: 354000 },
      { account: "platform_fee", paise: -300000 },
      { account: "gst_payable", paise: -54000 },
    ]);
    expect(feeRecognitionLines(fees, { platform_fee: 300000, gst_payable: 54000 })).toEqual([]);
  });
});
