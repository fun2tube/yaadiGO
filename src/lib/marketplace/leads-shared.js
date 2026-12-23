/**
 * Custom-trip leads sold to agents (plan, "Custom-trip leads"): the rules a
 * screen and the server share. Prices are YaadiGo's to set on each listing;
 * the only fixed numbers are the ones agreed in the plan: up to 3 buyers by
 * default, and a 48-hour window to report a bad lead for credit back.
 */

export const DEFAULT_MAX_BUYERS = 3;
export const CREDIT_BACK_HOURS = 48;

// ---------------------------------------------------------------------------
// Lead settings (admin → Partners → Lead settings). Pack sizes are the three
// Pankaj named; their prices are empty until YaadiGo sets them, and a pack
// with no price cannot be sold. The other numbers are the plan's defaults.
// ---------------------------------------------------------------------------

export const PACK_SIZES = [50, 100, 200];

export const LEAD_DEFAULTS = {
  packs: PACK_SIZES.map((leads) => ({ leads, price: null })),
  // Credits one lead costs. 1 means a pack of 100 buys 100 leads.
  creditsPerLead: 1,
  // How many agents may buy one lead. 1 makes every lead exclusive.
  maxBuyers: DEFAULT_MAX_BUYERS,
  // Hours an agent has to report a bad lead; the credit comes back at once,
  // so they can pick another lead in its place.
  badLeadHours: CREDIT_BACK_HOURS,
  // Only leads a person has checked by WhatsApp or call can be sold.
  verifyRequired: true,
  // Corporate enquiries (offsites, MICE, travel desk) stay with YaadiGo's own
  // team unless this is turned on.
  sellCorporate: false,
};

const intIn = (value, min, max, fallback) => {
  const n = Number(value);
  return Number.isInteger(n) && n >= min && n <= max ? n : fallback;
};

/** Whatever was saved, made safe; anything missing falls back to the default. */
export function normalizeLeadSettings(saved = {}) {
  const packs = PACK_SIZES.map((leads) => {
    const row = (saved.packs ?? []).find((p) => Number(p?.leads) === leads);
    const price = row?.price === null || row?.price === undefined || row?.price === "" ? null : Number(row.price);
    return { leads, price: Number.isInteger(price) && price > 0 ? price : null };
  });
  return {
    packs,
    creditsPerLead: intIn(saved.creditsPerLead, 1, 20, LEAD_DEFAULTS.creditsPerLead),
    maxBuyers: intIn(saved.maxBuyers, 1, 10, LEAD_DEFAULTS.maxBuyers),
    badLeadHours: intIn(saved.badLeadHours, 0, 168, LEAD_DEFAULTS.badLeadHours),
    verifyRequired: saved.verifyRequired === undefined ? LEAD_DEFAULTS.verifyRequired : Boolean(saved.verifyRequired),
    sellCorporate: saved.sellCorporate === undefined ? LEAD_DEFAULTS.sellCorporate : Boolean(saved.sellCorporate),
  };
}

// ---------------------------------------------------------------------------
// Verification: a person checks every enquiry before it can be sold.
// ---------------------------------------------------------------------------

export const VERIFY_METHODS = [
  { value: "whatsapp", label: "WhatsApp" },
  { value: "call", label: "Call" },
];

export const VERIFY_OUTCOMES = [
  { value: "verified", label: "Real and planning a trip", good: true },
  { value: "no_answer", label: "No reply yet" },
  { value: "not_interested", label: "Not planning now" },
  { value: "wrong_number", label: "Wrong number" },
  { value: "fake", label: "Spam or fake" },
];

export function isVerified(lead) {
  return lead?.verification?.status === "verified";
}

/** The message staff send from their own WhatsApp to check an enquiry. */
export function verifyMessage(lead) {
  const first = firstNameOf(lead?.name);
  const where = String(lead?.destination ?? "").trim();
  return `Hi ${first}, this is YaadiGo. You asked about ${where ? `a trip to ${where}` : "a trip"} on our site. Is this still something you're planning? Reply YES and a travel expert will call you.`;
}

// ---------------------------------------------------------------------------
// What an agent can filter the market by.
// ---------------------------------------------------------------------------

export const TRIP_TYPES = [
  { value: "family", label: "Family" },
  { value: "couple", label: "Couple" },
  { value: "friends", label: "Friends" },
  { value: "solo", label: "Solo" },
  { value: "corporate", label: "Corporate" },
  { value: "other", label: "Other" },
];

// The site's own budget bands (lib/planner.js), per person.
export const BUDGET_FILTERS = [
  { value: "shoestring", label: "Under ₹25k", max: 25_000 },
  { value: "comfortable", label: "₹25k – ₹50k", max: 50_000 },
  { value: "premium", label: "₹50k – ₹1L", max: 100_000 },
  { value: "luxury", label: "Above ₹1L", max: Infinity },
];

export const FRESHNESS = [
  { value: "1", label: "Today" },
  { value: "3", label: "Last 3 days" },
  { value: "7", label: "Last 7 days" },
];

// How a lead staff add by hand reached YaadiGo.
export const MANUAL_SOURCES = [
  { value: "phone", label: "Phone call" },
  { value: "whatsapp", label: "WhatsApp message" },
  { value: "instagram", label: "Instagram DM" },
  { value: "meta-ads", label: "Meta ads (sheet)" },
  { value: "referral", label: "Referral" },
  { value: "walk-in", label: "Walk-in" },
];

/** A company's enquiry: an offsite, a MICE event or a travel desk. */
export const isCorporate = (lead) => String(lead?.source ?? "").startsWith("corporate");

export const SOURCE_LABELS = {
  "corporate-offsite": "Corporate offsite",
  "corporate-mice": "Corporate MICE",
  "corporate-desk": "Corporate travel desk",
  "trip-chat": "Yaadi chat",
  "unpaid-checkout": "Started booking, didn't pay",
  "meta-ads": "Meta ads",
  phone: "Phone call",
  whatsapp: "WhatsApp",
  instagram: "Instagram",
  referral: "Referral",
  "walk-in": "Walk-in",
  concierge: "Yaadi assistant",
  planner: "AI planner",
  contact: "Website form",
  practice: "Practice (not real)",
};

export function sourceLabel(source) {
  if (!source) return "Website";
  return SOURCE_LABELS[source] ?? "Website";
}

const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;

/** The filterable facts of a lead, as staff first see them on the listing. */
export function listingFacts(lead, { parseMonth } = {}) {
  const month = lead.departureDate
    ? String(lead.departureDate).slice(0, 7)
    : parseMonth
      ? parseMonth(lead.dates)
      : null;

  const people = (Number(lead.adults) || 0) + (lead.children ?? []).length + (Number(lead.infants) || 0) || Number(lead.groupSize) || null;

  let budgetBand = BUDGET_FILTERS.some((b) => b.value === lead.budget) ? lead.budget : null;
  if (!budgetBand && Number(lead.budgetAmount) > 0) {
    const perPerson = lead.budgetPerPerson === false && people ? lead.budgetAmount / people : lead.budgetAmount;
    budgetBand = BUDGET_FILTERS.find((b) => perPerson < b.max)?.value ?? null;
  }

  let tripType = null;
  if (lead.company) tripType = "corporate";
  else if ((lead.children ?? []).length || Number(lead.infants)) tripType = "family";
  else if (people === 1) tripType = "solo";
  else if (people === 2) tripType = "couple";
  else if (people >= 3) tripType = "friends";

  return {
    travelMonth: month && MONTH.test(month) ? month : null,
    groupSize: people,
    budgetBand,
    tripType,
    source: lead.source ?? null,
  };
}

/**
 * The market's filters, applied to listings. Every filter is optional and an
 * empty value means "any". `now` is a time in ms.
 */
export function matchesFilters(listing, filters = {}, now = Date.now()) {
  const f = filters ?? {};
  if (f.q) {
    const words = String(f.q).toLowerCase().split(/\s+/).filter(Boolean);
    const hay = `${listing.destination} ${listing.request}`.toLowerCase();
    if (!words.every((w) => hay.includes(w))) return false;
  }
  if (f.month && listing.travelMonth !== f.month) return false;
  if (f.budget && listing.budgetBand !== f.budget) return false;
  if (f.type && listing.tripType !== f.type) return false;
  if (f.source && listing.source !== f.source) return false;
  const min = Number(f.minPeople);
  if (Number.isInteger(min) && min > 0 && !(Number(listing.groupSize) >= min)) return false;
  const days = Number(f.fresh);
  if (Number.isInteger(days) && days > 0) {
    const listed = new Date(listing.createdAt).getTime();
    if (now - listed > days * 86_400_000) return false;
  }
  return true;
}

/**
 * What the next `credits` cost an agent, in paise, at the average value of
 * the credits they hold. Spending the last credit takes exactly what is left,
 * so the value booked never drifts from what was paid.
 */
export function spendValuePaise({ balanceCredits, valuePaise }, credits) {
  if (!(balanceCredits > 0) || !(credits > 0)) return 0;
  if (credits >= balanceCredits) return valuePaise;
  return Math.round((valuePaise * credits) / balanceCredits);
}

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
export function canClaimCredit(purchase, now, hours = CREDIT_BACK_HOURS) {
  if (purchase.creditedAt || purchase.creditReason) return false;
  return now - new Date(purchase.createdAt).getTime() <= hours * 3_600_000;
}
