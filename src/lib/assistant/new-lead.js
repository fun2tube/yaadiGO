import "server-only";

import { captureLead } from "@/lib/crm/leads";
import { createRecord } from "@/lib/cms/records";
import { isPractice, PRACTICE_SOURCE } from "@/lib/crm/practice-shared";
import { userCan } from "@/lib/crm/schema";

/**
 * Save a lead the person dictated and approved.
 *
 * The same capture as the Add lead form, so a repeat joins the lead already
 * there. The person who brought it in keeps it, unless they are not in sales.
 */
export async function saveNewLead(input, { actor }) {
  const { quote, note, ...details } = input;
  void quote;
  const enquiry = {
    ...details,
    destination: details.destination || null,
    dates: details.dates || null,
    groupSize: details.groupSize ?? null,
    email: null,
    message: [note, `Added by ${actor.name ?? actor.email}`].filter(Boolean).join("\n"),
    visitId: null,
  };
  if (isPractice(actor)) {
    // No customer record, no alerts, no acknowledgement.
    const now = new Date().toISOString();
    return createRecord("leads", { ...enquiry, name: `${enquiry.name} (Practice)`, source: PRACTICE_SOURCE, status: "new", ownerId: actor.id, notes: [], followUpAt: now, receivedAt: now });
  }
  return captureLead(enquiry, { ownerId: actor.role === "sales" && userCan(actor, "leads.write") ? actor.id : null });
}
