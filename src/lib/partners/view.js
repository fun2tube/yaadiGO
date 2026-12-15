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
