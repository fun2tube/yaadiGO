/**
 * Which lead to work first, and what to do with it.
 *
 * A score from 0 to 100 built only from what the lead record already holds,
 * so it is instant, free and explainable: every point comes with the reason
 * shown on screen. It ranks; it does not predict a booking probability, and
 * the screen never presents it as one.
 *
 *   freshness   a lead called while the enquiry is warm is easier to win
 *   trip date   a near, fixed date means a decision soon
 *   budget      a stated budget means a real plan
 *   group       more travellers, more value
 *   contact     a phone number can be called today
 *   stage       a lead already qualified or quoted is closer
 *   no answers  repeated unanswered calls cool it down
 *
 * Pure: `now` is passed in, so tests and the page agree on one clock.
 */

const HOUR = 3600000;
const DAY = 24 * HOUR;

const ts = (v) => {
  const t = v ? new Date(v).getTime() : NaN;
  return Number.isFinite(t) ? t : null;
};

export const TIERS = [
  { key: "hot", label: "Hot", min: 65 },
  { key: "warm", label: "Warm", min: 40 },
  { key: "cool", label: "Cool", min: 0 },
];

export function ago(ms) {
  if (ms < HOUR) return `${Math.max(1, Math.round(ms / 60000))} min`;
  if (ms < DAY) return `${Math.round(ms / HOUR)} h`;
  return `${Math.round(ms / DAY)} d`;
}

function travellers(lead) {
  const kids = Array.isArray(lead.children) ? lead.children.length : 0;
  return (lead.adults ?? 0) + kids + (lead.infants ?? 0) || lead.groupSize || 0;
}

export function scoreLead(lead, { now = Date.now() } = {}) {
  const reasons = [];
  let score = 0;
  const add = (points, reason) => {
    score += points;
    if (reason) reasons.push({ points, reason });
  };

  const received = ts(lead.receivedAt ?? lead.createdAt);
  const age = received === null ? null : now - received;
  if (age !== null) {
    if (age < HOUR) add(25, "Enquired in the last hour");
    else if (age < DAY) add(18, `Enquired ${ago(age)} ago`);
    else if (age < 3 * DAY) add(10, null);
    else add(3, null);
  }

  const start = ts(lead.departureDate);
  if (start !== null && start > now) {
    const days = Math.round((start - now) / DAY);
    if (days <= 14) add(18, `Travels in ${days} day${days === 1 ? "" : "s"}`);
    else if (days <= 90) add(20, `Travels in ${Math.round(days / 7)} weeks`);
    else add(8, null);
  } else if (lead.dates) {
    add(6, null);
  }

  if (lead.budgetAmountPaise || lead.budget) add(15, "Gave a budget");

  const people = travellers(lead);
  if (people >= 6) add(15, `Group of ${people}`);
  else if (people >= 2) add(10, null);

  if (lead.phone) add(10, null);
  else if (lead.email) add(4, null);

  if (["qualified", "quoted", "negotiating"].includes(lead.status)) add(10, "Already in talks");

  const missed = (lead.calls ?? []).filter((c) => c.outcome === "no-answer" || c.outcome === "busy").length;
  if (missed > 0) add(-Math.min(15, missed * 5), `${missed} unanswered call${missed === 1 ? "" : "s"}`);

  score = Math.max(0, Math.min(100, score));
  const tier = TIERS.find((t) => score >= t.min);
  reasons.sort((a, b) => Math.abs(b.points) - Math.abs(a.points));
  return { score, tier: tier.key, tierLabel: tier.label, reasons: reasons.slice(0, 2).map((r) => r.reason) };
}

/**
 * The one next step for a lead, as a verb the button can carry.
 * `kind` picks the action the screen offers: call, whatsapp, quote or open.
 */
export function nextStep(lead, { now = Date.now() } = {}) {
  const due = ts(lead.followUpAt);
  const first = String(lead.name ?? "").split(" ")[0];
  if (due !== null && due < now) return { kind: "call", label: "Follow up", why: `Follow-up was due ${ago(now - due)} ago` };
  switch (lead.status ?? "new") {
    case "new": {
      const missed = (lead.calls ?? []).length;
      return missed > 0
        ? { kind: "whatsapp", label: "WhatsApp", why: `No answer on ${missed} call${missed === 1 ? "" : "s"}. A message may land better` }
        : { kind: "call", label: "Call now", why: first ? `${first} hasn't been called yet` : "Not called yet" };
    }
    case "contacted":
      return lead.departureDate && (lead.budgetAmountPaise || lead.budget)
        ? { kind: "quote", label: "Draft quote", why: "Dates and budget are in. Ready for a quote" }
        : { kind: "call", label: "Qualify", why: `Missing ${lead.departureDate ? "budget" : "travel dates"}` };
    case "qualified":
      return { kind: "quote", label: "Draft quote", why: "Qualified, no quote sent yet" };
    case "quoted":
    case "negotiating":
      return { kind: "whatsapp", label: "Nudge", why: "Quote sent, waiting on a decision" };
    default:
      return { kind: "open", label: "Open", why: null };
  }
}

/** A short WhatsApp message for the desk to send, never sent by us. */
export function followUpDraft(lead, { brand = "YaadiGo" } = {}) {
  const first = String(lead.name ?? "").split(" ")[0] || "there";
  const where = lead.destination ? ` ${lead.destination}` : "";
  if (lead.status === "quoted" || lead.status === "negotiating") {
    return `Hi ${first}, this is ${brand}. Did you get a chance to look at the${where} quote? Happy to tweak dates, hotels or budget.`;
  }
  return `Hi ${first}, this is ${brand} about your${where} trip enquiry. When's a good time for a quick call?`;
}

/** Open leads, best first, each with its score and next step. */
export function rankLeads(leads, { now = Date.now(), open = ["new", "contacted", "qualified", "quoted", "negotiating"] } = {}) {
  return (leads ?? [])
    .filter((l) => open.includes(l.status ?? "new"))
    .map((lead) => ({ lead, ...scoreLead(lead, { now }), next: nextStep(lead, { now }) }))
    .sort((a, b) => b.score - a.score);
}
