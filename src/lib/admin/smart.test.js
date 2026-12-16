import { describe, it, expect } from "vitest";
import { scoreLead, nextStep, rankLeads, followUpDraft } from "./lead-score.js";
import { answerQuestion } from "./ask.js";
import { buildBriefing } from "./briefing.js";
import { attentionItems } from "./attention.js";

const NOW = Date.parse("2026-12-15T10:00:00Z");
const h = (n) => new Date(NOW - n * 3600000).toISOString();
const inDays = (n) => new Date(NOW + n * 86400000).toISOString().slice(0, 10);

describe("lead scoring", () => {
  it("puts a fresh, dated, budgeted group above a cold bare enquiry", () => {
    const hot = scoreLead({ receivedAt: h(0.5), departureDate: inDays(30), budgetAmountPaise: 2500000, adults: 4, phone: "9" }, { now: NOW });
    const cold = scoreLead({ receivedAt: h(24 * 10), email: "a@b.c" }, { now: NOW });
    expect(hot.tier).toBe("hot");
    expect(cold.tier).toBe("cool");
    expect(hot.reasons[0]).toBe("Enquired in the last hour");
  });

  it("cools a lead after unanswered calls and says why", () => {
    const lead = { receivedAt: h(2), phone: "9", calls: [{ outcome: "no-answer" }, { outcome: "busy" }] };
    expect(scoreLead(lead, { now: NOW }).reasons).toContain("2 unanswered calls");
    expect(nextStep({ ...lead, status: "new" }, { now: NOW }).kind).toBe("whatsapp");
  });

  it("stays within 0 to 100", () => {
    const s = scoreLead({ calls: Array(9).fill({ outcome: "no-answer" }) }, { now: NOW });
    expect(s.score).toBe(0);
  });

  it("suggests the step that moves each stage on", () => {
    expect(nextStep({ name: "Riya Sen", status: "new" }, { now: NOW })).toMatchObject({ kind: "call", why: "Riya hasn't been called yet" });
    expect(nextStep({ status: "qualified" }, { now: NOW }).kind).toBe("quote");
    expect(nextStep({ status: "contacted", departureDate: inDays(9) }, { now: NOW }).why).toBe("Missing budget");
    expect(nextStep({ status: "quoted", followUpAt: h(5) }, { now: NOW }).label).toBe("Follow up");
  });

  it("drafts a follow-up in the customer's terms", () => {
    expect(followUpDraft({ name: "Riya Sen", destination: "Spiti", status: "quoted" })).toContain("Spiti quote");
  });

  it("ranks open leads only", () => {
    const ranked = rankLeads([{ id: "a", status: "won" }, { id: "b", status: "new", receivedAt: h(1) }], { now: NOW });
    expect(ranked.map((r) => r.lead.id)).toEqual(["b"]);
  });
});

describe("ask anything", () => {
  const data = {
    bookings: [{ id: "b1", status: "confirmed", name: "Aman", advance: 500000, tripTitle: "Spiti" }, { id: "b2", status: "paid" }],
    leads: [{ id: "l1", name: "Riya", status: "new", receivedAt: h(1), phone: "9" }],
    trips: [{ slug: "kasol", title: "Kasol weekend", departures: [{ id: "d", start: inDays(4), capacity: 12, seatsLeft: 5, status: "available" }] }],
    board: [{ slug: "kasol", title: "Kasol weekend", status: "published", main: null }],
    agents: [],
  };

  it("answers who hasn't paid", () => {
    const a = answerQuestion("Who hasn't paid yet?", data, { now: NOW });
    expect(a.answer).toBe("1 confirmed booking hasn't paid the advance yet, ₹5,000 in all.");
    expect(a.rows[0].href).toBe("/admin/bookings/b1");
  });

  it("understands Hinglish", () => {
    expect(answerQuestion("kisne pay nahi kiya", data, { now: NOW }).topic).toBe("unpaid");
    expect(answerQuestion("kasol mein seats kitni bachi", data, { now: NOW }).answer).toBe("5 seats left across 1 departure.");
  });

  it("ranks who to call", () => {
    expect(answerQuestion("Which leads should I call first?", data, { now: NOW }).answer).toMatch(/^Start with Riya/);
  });

  it("finds trips without an agent", () => {
    expect(answerQuestion("trips without an agent", data, { now: NOW }).answer).toBe("1 live trip has no agent.");
  });

  it("says so when it doesn't understand, instead of guessing", () => {
    const a = answerQuestion("what's the weather in Manali", data, { now: NOW });
    expect(a.understood).toBe(false);
    expect(a.suggestions.length).toBeGreaterThan(0);
  });
});

describe("early warnings and briefing", () => {
  it("warns about a departure filling slowly", () => {
    const trips = [{ slug: "t", title: "Spiti", departures: [{ id: "d", start: inDays(10), capacity: 12, booked: 2, held: 0, status: "available" }] }];
    const { items } = attentionItems({ can: { catalogue: true }, trips }, { now: NOW });
    expect(items.find((i) => i.key === "slow")?.hint).toMatch(/^Spiti: 2 of 12 seats, leaves \d{1,2} [A-Z][a-z]{2}$/);
  });

  it("leads the briefing with the most urgent job", () => {
    const lines = buildBriefing({ items: [{ tone: "warn", count: 2, title: "holds run out soon" }], ranked: [], departures: [] });
    expect(lines[0]).toBe("2 holds run out soon.");
    expect(buildBriefing({})).toEqual(["A quiet day. Nothing is waiting on you."]);
  });
});
