/**
 * Custom-trip leads sold to agents (plan, "Custom-trip leads"): the rules a
 * screen and the server share. Prices are YaadiGo's to set on each listing;
 * the only fixed numbers are the ones agreed in the plan: up to 3 buyers by
 * default, and a 48-hour window to report a bad lead for credit back.
 */

export const DEFAULT_MAX_BUYERS = 3;
export const CREDIT_BACK_HOURS = 48;

/** How long the agent tied up for the destination sees a lead alone. A setting. */
export function firstLookHours(source = {}) {
  const n = Number(source.YAADIGO_LEAD_FIRST_LOOK_HOURS);
  return source.YAADIGO_LEAD_FIRST_LOOK_HOURS !== undefined && Number.isInteger(n) && n >= 0 && n <= 72 ? n : 24;
}

export const CREDIT_REASONS = [
  { value: "wrong_number", label: "Wrong or switched-off number" },
  { value: "duplicate", label: "I already had this traveller" },
  { value: "already_booked", label: "They have already booked" },
];

export const PROGRESS = [
  { value: "new", label: "Not called yet" },
  { value: "contacted", label: "Talked to them" },
  { value: "quoted", label: "Sent a quote" },
  { value: "won", label: "Booked with me" },
  { value: "lost", label: "Didn't book" },
];

const PHONE = /(?:\+?91[\s-]*)?(?:\d[\s-]*){10,}/g;
const EMAIL = /[^\s@]+@[^\s@]+\.[^\s@]+/g;
const LINK = /\bhttps?:\/\/\S+|\bwww\.\S+/gi;

/** Takes contact details out of free text before agents can read it. */
export function maskContacts(text) {
  return String(text ?? "")
    .replace(EMAIL, "[email hidden]")
    .replace(LINK, "[link hidden]")
    .replace(PHONE, "[number hidden]")
    .trim();
}

export function firstNameOf(name) {
  return String(name ?? "").trim().split(/\s+/)[0] || "Traveller";
}

const groupLine = (lead) => {
  const adults = Number(lead.adults) || 0;
  const kids = (lead.children ?? []).length + (Number(lead.infants) || 0);
  if (adults || kids) return [adults ? `${adults} adult${adults === 1 ? "" : "s"}` : null, kids ? `${kids} child${kids === 1 ? "" : "ren"}` : null].filter(Boolean).join(", ");
  return lead.groupSize ? `${lead.groupSize} travelling` : null;
};

/** The listing as staff first see it: everything an agent may read, no contacts. */
export function listingDraft(lead) {
  const when = lead.departureDate
    ? `${lead.departureDate}${lead.returnDate ? ` to ${lead.returnDate}` : ""}${lead.departureFlexible ? " (flexible)" : ""}`
    : lead.dates;
  const lines = [
    when ? `When: ${when}` : null,
    groupLine(lead) ? `Who: ${groupLine(lead)}` : null,
    lead.budget ? `Budget: ${lead.budget}` : null,
    lead.interests?.length ? `Likes: ${lead.interests.join(", ")}` : null,
    lead.message ? maskContacts(lead.message) : null,
  ].filter(Boolean);
  return {
    firstName: firstNameOf(lead.name),
    destination: String(lead.destination ?? "").trim(),
    request: lines.join("\n"),
  };
}

/**
 * Whether this agent can buy this listing now, and if not, why, in words for
 * the button. `now` is a time in ms.
 */
export function buyState({ listing, agent, buyers, mine, balance, now }) {
  if (mine) return { ok: false, owned: true };
  if (listing.status !== "listed") return { ok: false, reason: "No longer for sale" };
  if (buyers >= listing.maxBuyers) return { ok: false, reason: "Sold out" };
  if (agent.status !== "approved") return { ok: false, reason: "Opens once your account is approved" };
  const until = listing.firstLookUntil ? new Date(listing.firstLookUntil).getTime() : 0;
  if (listing.firstLookAgentId && listing.firstLookAgentId !== agent.id && until > now) {
    return { ok: false, reason: "Offered first to the agent for this destination", opensAt: until };
  }
  if (balance < listing.priceCredits) return { ok: false, reason: "Not enough credits", short: listing.priceCredits - balance };
  return { ok: true };
}

/** A purchase can be reported for credit back within the window, once. */
export function canClaimCredit(purchase, now) {
  if (purchase.creditedAt || purchase.creditReason) return false;
  return now - new Date(purchase.createdAt).getTime() <= CREDIT_BACK_HOURS * 3_600_000;
}
