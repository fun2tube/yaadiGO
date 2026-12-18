import { AGENT_STATUSES, KYC_KINDS, formatPercent } from "@/lib/partners/agents-shared";

export { formatPercent };

export function statusMeta(status) {
  return AGENT_STATUSES.find((s) => s.value === status) ?? AGENT_STATUSES[0];
}

export function kycMeta(kind) {
  return KYC_KINDS.find((k) => k.value === kind) ?? { value: kind, label: kind, hint: "" };
}

export const DOC_TONE = { verified: "good", pending: "warn", rejected: "danger", missing: "muted" };
export const DOC_LABEL = { verified: "Checked", pending: "Being checked", rejected: "Needs a new copy", missing: "Not uploaded" };

export function shortDate(value) {
  if (!value) return null;
  const date = typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) ? new Date(`${value}T00:00:00+05:30`) : new Date(value);
  return date.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Kolkata" });
}

export function fileSize(bytes) {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/**
 * What an agent reads on their home screen for each kind of activity. Only
 * news for them is listed; their own actions are not news.
 */
export const AGENT_NEWS = {
  approved: { title: "You're approved", tone: "good" },
  "document.verified": { title: "Paper checked", tone: "good" },
  "document.rejected": { title: "A paper needs a new copy", tone: "warn" },
  "assigned.main": { title: "A trip is waiting for you", tone: "info" },
  "assigned.backup": { title: "You're backup on a trip", tone: "info" },
  "departure.approved": { title: "Departure is live", tone: "good" },
  "departure.returned": { title: "Departure sent back", tone: "warn" },
  "booking.new": { title: "New booking", tone: "good" },
  "payout.recorded": { title: "Money sent", tone: "good" },
  "payout.reversed": { title: "Payout corrected", tone: "warn" },
  suspended: { title: "Account paused", tone: "warn" },
  reinstated: { title: "Account active again", tone: "good" },
  "lead.offered": { title: "A new lead for you", tone: "info" },
  "credits.added": { title: "Lead credits added", tone: "good" },
  "lead.credited": { title: "Credits returned for a lead", tone: "good" },
  "trip.upcoming": { title: "A traveller leaves soon", tone: "info" },
};

/** Where tapping a piece of news (in the app or on the phone) takes the agent. */
export function agentNewsHref(type) {
  const t = String(type ?? "");
  if (t.startsWith("lead.") || t.startsWith("credits.")) return "/partner/leads";
  if (t.startsWith("document.")) return "/partner/papers";
  if (t.startsWith("payout.")) return "/partner/money";
  if (t.startsWith("assigned.") || t.startsWith("departure.") || t === "booking.new" || t === "trip.upcoming") return "/partner/trips";
  return "/partner";
}
