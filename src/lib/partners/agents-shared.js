/**
 * The partner rules that both the server and the browser need: statuses,
 * the papers list, commission limits and the agreement wording. No database
 * and no server-only imports, so client components can use it.
 */

export const AGENT_STATUSES = [
  { value: "applied", label: "Applied", tone: "warn" },
  { value: "approved", label: "Approved", tone: "good" },
  { value: "suspended", label: "Suspended", tone: "danger" },
  { value: "removed", label: "Removed", tone: "muted" },
];

/** 15% for the pilot season, 18% standard, 20% with paid promotion (plan, "My calls"). */
export const COMMISSION_PRESETS = [
  { bps: 1500, label: "15% pilot" },
  { bps: 1800, label: "18% standard" },
  { bps: 2000, label: "20% with paid promotion" },
];
export const MIN_COMMISSION_BPS = 1500;
export const MAX_COMMISSION_BPS = 2000;

/**
 * The papers. Numbers are never typed into a field and stored: the file is
 * the record, checked by a person. Aadhaar is only ever the masked copy.
 */
export const KYC_KINDS = [
  { value: "pan", label: "PAN card", hint: "Business PAN, or the owner's for a proprietorship", required: true },
  {
    value: "registration",
    label: "Business registration",
    hint: "Udyam, shop licence, partnership deed or company certificate",
    required: true,
  },
  { value: "bank", label: "Bank proof", hint: "Cancelled cheque or a bank letter in the business name", required: true },
  {
    value: "address",
    label: "Office address proof",
    hint: "Utility bill or rent agreement. Aadhaar only as the masked copy",
    required: true,
  },
  { value: "gst", label: "GST certificate", hint: "If you are registered", required: false },
  { value: "tourism", label: "Tourism registration", hint: "State tourism or Ministry of Tourism, if you have it", required: false },
  { value: "other", label: "Anything else", hint: "Insurance, awards, permits", required: false },
];
export const REQUIRED_KYC = KYC_KINDS.filter((k) => k.required).map((k) => k.value);
export const KYC_VALUES = KYC_KINDS.map((k) => k.value);

export const MAX_FILE_BYTES = 5 * 1024 * 1024;
export const MAX_DOCUMENTS = 25;
export const ACCEPTED_FILE_TYPES = "application/pdf,image/jpeg,image/png,image/webp";

/**
 * The trip agreement the agent accepts in their dashboard. A short plain
 * summary of the phase 1 terms, versioned so an acceptance always points at
 * the words that were on screen. A lawyer reviews the full text before the
 * first live trip; bump the version when it changes.
 */
export const AGREEMENT_VERSION = "2026-12-draft-2";

export function agreementTerms({ tripTitle, role, commissionBps, commissionFixed }) {
  const fee = commissionFixed
    ? `${formatRupeesPlain(commissionFixed)} for every booking made through YaadiGo`
    : `${formatPercent(commissionBps)} of the trip price for every seat sold through YaadiGo`;
  const terms = [
    `YaadiGo lists and sells "${tripTitle}" under the YaadiGo name. You run the trip on the ground.`,
    `YaadiGo's commission is ${fee}.`,
    "Every place you give to YaadiGo is honoured. A confirmed traveller is never moved or dropped for a direct booking.",
    "Travellers pay YaadiGo only the booking amount when they book, and pay you the balance directly. YaadiGo holds the booking amounts until the trip is completed and the complaint window closes, then pays them to you less its commission and any refunds. If the commission is more than the booking amounts held, you pay YaadiGo the difference.",
    "If you cancel a departure, every traveller gets a full refund or a new date, and the penalty in the full agreement applies.",
    "Prices, sharing types and cancellation policy are set by you from YaadiGo's templates and go live after YaadiGo approves them.",
    "Traveller contact details are used only to run this trip.",
  ];
  if (role === "backup") {
    terms.unshift("You are the backup agent: you step in and run the trip if the main agent cannot.");
  }
  return terms;
}

function formatRupeesPlain(rupees) {
  return `₹${Number(rupees).toLocaleString("en-IN")}`;
}

/** A trip's commission in words: "15%" or "₹1,500 per booking". */
export function formatCommission({ commissionBps, commissionFixed } = {}) {
  return commissionFixed ? `${formatRupeesPlain(commissionFixed)} per booking` : formatPercent(commissionBps);
}

/** Fixed fee per booking for one trip: whole rupees, ₹1 to ₹1,00,000, or null. */
export function checkFixedFee(value) {
  if (value === undefined || value === null || value === "") return null;
  const n = Number(value);
  return Number.isInteger(n) && n >= 1 && n <= 100000 ? n : NaN;
}

export function formatPercent(bps) {
  const pct = Number(bps) / 100;
  return `${Number.isInteger(pct) ? pct : pct.toFixed(1)}%`;
}

/**
 * Where the papers stand, per required kind: the best paper wins (verified
 * over pending over rejected), so a re-upload after a rejection shows as
 * waiting rather than still rejected.
 */
export function kycProgress(docs) {
  const rank = { verified: 3, pending: 2, rejected: 1 };
  const byKind = Object.fromEntries(
    KYC_KINDS.map((k) => {
      const best = docs
        .filter((d) => d.kind === k.value)
        .sort((a, b) => (rank[b.status] ?? 0) - (rank[a.status] ?? 0))[0];
      return [k.value, best?.status ?? "missing"];
    })
  );
  const required = REQUIRED_KYC.map((kind) => byKind[kind]);
  return {
    byKind,
    verified: required.filter((s) => s === "verified").length,
    uploaded: required.filter((s) => s !== "missing").length,
    required: REQUIRED_KYC.length,
    complete: required.every((s) => s === "verified"),
    waiting: docs.filter((d) => d.status === "pending").length,
  };
}

/**
 * GST registration, asked for at sign-up.
 *
 * The GSTIN is optional when they join — a small operator under the turnover
 * threshold has none — but before the first payout every agent either gives
 * one or says they are below the threshold (gstReadyForPayout). YaadiGo's
 * commission invoice and any GST TCS on payouts both hang off this.
 */
export const GST_STATUSES = [
  { value: "registered", label: "GST registered", tone: "good" },
  { value: "below_threshold", label: "Below GST threshold", tone: "muted" },
  { value: "unknown", label: "GST not given yet", tone: "warn" },
];

/** State codes in a GSTIN: 01–38 for states and UTs, 97 other territory, 99 centre. */
const GST_STATE_CODES = new Set([
  ...Array.from({ length: 38 }, (_, i) => String(i + 1).padStart(2, "0")),
  "97",
  "99",
]);

const GSTIN_SHAPE = /^(\d{2})([A-Z]{5}\d{4}[A-Z])([1-9A-Z])Z([0-9A-Z])$/;
const GST_ALPHABET = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ";

/** The 15th character: a base-36 check over the first 14 (GSTN's published scheme). */
export function gstinCheckChar(first14) {
  let sum = 0;
  for (let i = 0; i < 14; i += 1) {
    const value = GST_ALPHABET.indexOf(first14[i]);
    const product = value * (i % 2 === 0 ? 1 : 2);
    sum += Math.floor(product / 36) + (product % 36);
  }
  return GST_ALPHABET[(36 - (sum % 36)) % 36];
}

/**
 * Tidy and check a GSTIN as typed. Returns { gstin, stateCode, pan } or
 * { problem } with a sentence for the form. Spaces and lower case are fine;
 * a wrong shape, an unknown state or a failed check digit (almost always a
 * typo) are not.
 */
export function checkGstin(value) {
  const gstin = String(value ?? "").replace(/[\s-]+/g, "").toUpperCase();
  if (gstin.length !== 15) return { problem: "A GSTIN is 15 characters, like 05ABCDE1234F1Z6." };
  const match = GSTIN_SHAPE.exec(gstin);
  if (!match) return { problem: "That GSTIN isn't in the right format. Check it against your GST certificate." };
  if (!GST_STATE_CODES.has(match[1])) return { problem: "The first two digits of that GSTIN aren't a state code." };
  if (gstinCheckChar(gstin.slice(0, 14)) !== gstin[14]) {
    return { problem: "That GSTIN doesn't add up — one character is probably mistyped." };
  }
  return { gstin, stateCode: match[1], pan: match[2] };
}

/** Can money be paid out to this agent yet, as far as GST is concerned? */
export function gstReadyForPayout(agent) {
  return agent?.gstStatus === "registered" ? Boolean(agent.gstin) : agent?.gstStatus === "below_threshold";
}
