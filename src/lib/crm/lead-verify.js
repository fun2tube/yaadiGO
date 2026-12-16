import "server-only";

import { getRecord, updateRecord } from "@/lib/cms/records";
import { LEADS, addNote } from "@/lib/crm/leads";
import { VERIFY_METHODS, VERIFY_OUTCOMES, verifyMessage } from "@/lib/marketplace/leads-shared";
import { recordConversion } from "@/lib/analytics/conversions";

/**
 * A person checks every enquiry before it can be sold to agents: a WhatsApp
 * message or a call, and what came of it, who did it and when.
 *
 * Nothing here sends anything. The WhatsApp check opens staff's own WhatsApp
 * with the message ready (lib/crm/messages whatsappTo); this file records
 * that it was sent and, later, the answer. Automatic sending through the
 * WhatsApp Business API is a later step that needs its own account.
 */

const now = () => new Date().toISOString();

function entry(input, actor) {
  return {
    method: input.method,
    outcome: input.outcome ?? null,
    note: String(input.note ?? "").trim().slice(0, 500) || null,
    at: now(),
    byId: actor?.id ?? null,
    byName: actor?.name ?? null,
  };
}

/** Staff opened WhatsApp with the check message: noted, still unverified. */
export async function markCheckSent(id, { actor } = {}) {
  const lead = await getRecord(LEADS, id);
  if (!lead) return { error: "No such lead." };
  const prior = lead.verification ?? {};
  const history = [...(prior.history ?? []), entry({ method: "whatsapp", outcome: "sent" }, actor)].slice(-20);
  const verification = { ...prior, status: prior.status ?? "pending", checkSentAt: now(), history };
  const updated = await updateRecord(LEADS, id, { verification });
  // The first time a lead is confirmed real, Google Ads can count it.
  if (verification.status === "verified" && prior.status !== "verified") {
    await recordConversion({ kind: "verified_lead", ref: id, visitId: lead.visitId, phone: lead.phone, email: lead.email });
  }
  await addNote(id, "WhatsApp check sent to confirm the enquiry.", { actor });
  return { lead: updated, message: verifyMessage(lead) };
}

/** What came of the WhatsApp message or call. */
export async function recordCheck(id, input, { actor } = {}) {
  if (!VERIFY_METHODS.some((m) => m.value === input?.method)) return { error: "Say whether it was WhatsApp or a call." };
  const outcome = VERIFY_OUTCOMES.find((o) => o.value === input?.outcome);
  if (!outcome) return { error: "Pick what came of it." };
  const lead = await getRecord(LEADS, id);
  if (!lead) return { error: "No such lead." };

  const e = entry(input, actor);
  const prior = lead.verification ?? {};
  const verification = {
    ...prior,
    status: outcome.value === "no_answer" && prior.status === "verified" ? "verified" : outcome.value,
    method: e.method,
    at: e.at,
    byId: e.byId,
    byName: e.byName,
    note: e.note,
    history: [...(prior.history ?? []), e].slice(-20),
  };
  const updated = await updateRecord(LEADS, id, { verification });
  // The first time a lead is confirmed real, Google Ads can count it.
  if (verification.status === "verified" && prior.status !== "verified") {
    await recordConversion({ kind: "verified_lead", ref: id, visitId: lead.visitId, phone: lead.phone, email: lead.email });
  }
  const how = VERIFY_METHODS.find((m) => m.value === e.method).label;
  await addNote(id, `Checked by ${how}: ${outcome.label}.${e.note ? ` ${e.note}` : ""}`, { actor });
  return { lead: updated };
}
