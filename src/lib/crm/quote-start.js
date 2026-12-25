import "server-only";

import { listRecords } from "@/lib/cms/records";
import { listUsers } from "@/lib/cms/users";
import { rankMatches } from "@/lib/admin/search-shared";
import { emailKey, phoneKey } from "@/lib/crm/contact-keys";
import { listCustomersWithStats } from "@/lib/crm/customers";
import { findOpenLead, listLeads } from "@/lib/crm/leads";
import { openDraft, currentVersion } from "@/lib/crm/quote-versions";
import { OPEN_LEAD_STAGES, stageMeta, LEAD_STAGES, userCan } from "@/lib/crm/schema";
import { canSeeLead } from "@/lib/crm/scope";

/**
 * Who is this quotation for?
 *
 * "New quotation" used to answer with a link to the list of quotations, so it
 * went round in a circle. It now starts here: find the enquiry or the
 * customer, or add someone new, and go straight on to the prices.
 */

const MAX = 8;

function leadCard(lead, quotations) {
  const theirs = quotations.filter((q) => q.leadId === lead.id);
  // Where "quote them" should land: the draft in hand, else the one they have.
  const latest = openDraft(theirs) ?? currentVersion(theirs);
  return {
    id: lead.id,
    name: lead.name ?? "Unnamed",
    phone: lead.phone ?? null,
    detail: [lead.destination, lead.departureDate || lead.dates, lead.groupSize ? `${lead.groupSize} people` : null].filter(Boolean).join(" · "),
    stage: stageMeta(LEAD_STAGES, lead.status ?? "new").label,
    quotation: latest ? { id: latest.id, version: latest.version, draft: latest.status === "draft" } : null,
  };
}

/** Open enquiries and known customers matching a name, number or place; the newest enquiries when nothing is typed. */
export async function findForQuote(user, query = "") {
  const q = String(query ?? "").trim().slice(0, 80);
  const [leads, quotations] = await Promise.all([listLeads(), listRecords("quotations")]);
  const open = leads.filter((l) => OPEN_LEAD_STAGES.includes(l.status ?? "new") && canSeeLead(user, l));
  const found = q ? rankMatches(q, open, (l) => [l.name, l.phone, l.email, l.destination, l.company]) : open;

  let customers = [];
  if (q.length >= 2) {
    const all = await listCustomersWithStats({ ownerId: userCan(user, "team.read") ? null : user.id });
    // Someone with an open enquiry is already listed above, once.
    const busy = new Set(open.map((l) => l.customerId).filter(Boolean));
    customers = rankMatches(q, all, (c) => [c.name, c.phone, c.email, c.company, c.city])
      .filter((c) => !busy.has(c.id))
      .slice(0, MAX)
      .map(customerCard);
  }
  return { leads: found.slice(0, MAX).map((l) => leadCard(l, quotations)), customers };
}

export function customerCard(c) {
  return {
    id: c.id,
    name: c.name,
    phone: c.phone ?? "",
    email: c.email ?? "",
    detail: [c.phone, c.bookings ? `${c.bookings} trip${c.bookings === 1 ? "" : "s"} booked` : `${c.enquiries ?? 0} earlier enquir${c.enquiries === 1 ? "y" : "ies"}`]
      .filter(Boolean)
      .join(" · "),
  };
}

/** As a number or email is typed: whose is it already? */
export async function whoIs(user, { phone, email }) {
  if (!phoneKey(phone) && !emailKey(email)) return null;
  const lead = await findOpenLead({ phone, email });
  if (!lead) return null;
  if (canSeeLead(user, lead)) return { lead: leadCard(lead, await listRecords("quotations")) };
  const holder = (await listUsers()).find((u) => u.id === lead.ownerId);
  return { heldBy: holder?.name ?? "a colleague" };
}
