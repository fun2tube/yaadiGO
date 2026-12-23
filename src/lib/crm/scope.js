import { bookingScope, seesEveryLead, userCan } from "@/lib/crm/schema";

/**
 * Whose record is it?
 *
 * The screens always hid colleagues' leads and quotations, but the API behind
 * them did not check: with a link or an id, one salesperson could change,
 * take over, quote on or download another's work (full test, 2026-12-23).
 * Every route that takes a lead or quotation id asks here first. "No such…"
 * is the answer either way, so nothing says whether the record exists.
 */

/** Their own lead, one nobody owns yet, or any lead for someone who sees the team. */
export function canSeeLead(user, lead) {
  if (!lead || !(userCan(user, "leads.read") || userCan(user, "leads.write"))) return false;
  return seesEveryLead(user) || !lead.ownerId || lead.ownerId === user.id;
}

/**
 * Operations opens the lead behind a trip handed to them by name, to see what
 * the customer asked for. Only to read: changing a lead needs `leads.write`
 * and goes through canSeeLead.
 */
export function runsTripFor(user, bookings) {
  return userCan(user, "services.write") && (bookings ?? []).some((b) => b.opsOwnerId === user.id);
}

/** The same people as the register: the whole desk, or your own. */
export function canSeeQuotation(user, quotation) {
  if (!quotation || !userCan(user, "quotations.read")) return false;
  return bookingScope(user) === null || !quotation.ownerId || quotation.ownerId === user.id;
}

/** What the trip costs us is for the people who price it. */
export function quotationFor(user, quotation) {
  if (!quotation || userCan(user, "quotations.write")) return quotation;
  const { cost, margin, marginPercent, ...rest } = quotation;
  void [cost, margin, marginPercent];
  return { ...rest, lines: (quotation.lines ?? []).map(({ unitCost, ...line }) => { void unitCost; return line; }) };
}

/** Taking money in and paying it back: the desk that sold it, and accounts. */
export const canRecordMoney = (user) => userCan(user, "bookings.write") || userCan(user, "invoices.write");
