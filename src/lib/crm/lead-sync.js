import "server-only";

import { getRecord, listRecords } from "@/lib/cms/records";
import { LEADS, setStage } from "@/lib/crm/leads";
import { BOOKING_CANCELLED } from "@/lib/crm/schema";

const SOLD = new Set(["confirmed", "part-paid", "paid", "in-progress", "completed"]);

/**
 * The lead follows its bookings, so nobody updates two places: a confirmed or
 * paid booking makes it Won, and once every booking on it is cancelled it is
 * Lost, "Booking cancelled". A lead someone lost for another reason stays as is.
 *
 * Never throws: the booking has already changed, and a lead that is one step
 * behind must not undo that.
 */
export async function syncLeadWithBookings(leadId, { actor = null } = {}) {
  if (!leadId) return null;
  try {
    const [lead, all] = await Promise.all([getRecord(LEADS, leadId), listRecords("bookings")]);
    if (!lead) return null;
    const theirs = all.filter((b) => b.leadId === leadId);
    if (theirs.some((b) => SOLD.has(b.status))) {
      if (lead.status === "won") return null;
      return await setStage(leadId, "won", { actor });
    }
    if (theirs.length && theirs.every((b) => b.status === "cancelled") && lead.status !== "lost") {
      return await setStage(leadId, "lost", { actor, lostReason: BOOKING_CANCELLED });
    }
    return null;
  } catch (error) {
    console.error(`[lead-sync] ${leadId}: ${error?.message ?? error}`);
    return null;
  }
}
