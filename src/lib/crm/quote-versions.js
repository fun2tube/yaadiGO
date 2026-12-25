/**
 * One customer's quotations, as versions of one offer.
 *
 * Customers ask for changes again and again, so a trip collects v1, v2, v3…
 * Every screen that shows them answers the same two questions, "which one
 * does the customer have?" and "is a newer one being written?", here.
 *
 * Safe to import from the browser: no server-only dependencies.
 */

const newestFirst = (a, b) => (Number(b.version) || 0) - (Number(a.version) || 0);

/** The one the customer has now: the newest that went out and was not replaced. */
export function currentVersion(quotations) {
  const sent = (quotations ?? []).filter((q) => q.status !== "draft" && q.sentAt).sort(newestFirst);
  return sent.find((q) => q.status !== "superseded") ?? sent[0] ?? null;
}

/** The unsent one being worked on, if any. */
export function openDraft(quotations) {
  return (quotations ?? []).filter((q) => q.status === "draft").sort(newestFirst)[0] ?? null;
}

/** Every version, newest first, with what it is to the customer. */
export function versionList(quotations) {
  const current = currentVersion(quotations);
  return [...(quotations ?? [])].sort(newestFirst).map((q) => ({
    id: q.id,
    version: q.version,
    title: q.title,
    total: q.total ?? 0,
    travellers: q.travellers ?? null,
    sentAt: q.sentAt ?? null,
    createdAt: q.createdAt ?? null,
    byName: q.createdByName ?? null,
    asked: q.status === "rejected" ? q.decisionNote ?? null : null,
    status: q.status,
    state: stateOf(q, current),
  }));
}

function stateOf(q, current) {
  if (q.status === "draft") return { label: "Draft, not sent", tone: "neutral" };
  if (q.status === "superseded") {
    return q.sentAt ? { label: "Replaced", tone: "neutral" } : { label: "Discarded, never sent", tone: "neutral" };
  }
  if (q.status === "approved") return { label: "Approved", tone: "good" };
  if (q.status === "rejected") return { label: "Asked for changes", tone: "danger" };
  if (q.status === "expired") return { label: "Expired", tone: "neutral" };
  return q.id === current?.id ? { label: "With the customer now", tone: "warn" } : { label: "Sent", tone: "warn" };
}
