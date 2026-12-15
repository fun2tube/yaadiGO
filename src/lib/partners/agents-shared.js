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
export const AGREEMENT_VERSION = "2026-12-draft-1";

export function agreementTerms({ tripTitle, role, commissionBps }) {
  const pct = formatPercent(commissionBps);
  const terms = [
    `YaadiGo lists and sells "${tripTitle}" under the YaadiGo name. You run the trip on the ground.`,
    `YaadiGo's commission is ${pct} of the trip price for every seat sold through YaadiGo.`,
    "Every place you give to YaadiGo is honoured. A confirmed traveller is never moved or dropped for a direct booking.",
    "YaadiGo collects the booking amount and the balance. The balance reaches you before departure; the booking amount, less commission and any refunds, is paid after the trip is completed and the complaint window closes.",
    "If you cancel a departure, every traveller gets a full refund or a new date, and the penalty in the full agreement applies.",
    "Prices, sharing types and cancellation policy are set by you from YaadiGo's templates and go live after YaadiGo approves them.",
    "Traveller contact details are used only to run this trip.",
  ];
  if (role === "backup") {
    terms.unshift("You are the backup agent: you step in and run the trip if the main agent cannot.");
  }
  return terms;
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
