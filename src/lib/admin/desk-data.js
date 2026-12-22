import "server-only";
import { listRecords } from "@/lib/cms/records";
import { getTrips } from "@/lib/cms/catalogue";
import { listBookings } from "@/lib/cms/bookings";
import { userCan, visibleBookings } from "@/lib/crm/schema";
import { listAgents, assignmentBoard } from "@/lib/partners/agents";
import { pendingReviewCount } from "@/lib/partners/offers";

/**
 * Everything the admin home and "ask anything" read, loaded once and scoped
 * to what this person may open. Each source loads on its own, so a partner
 * table that isn't migrated yet costs its own rows, not the page. A
 * salesperson without team access sees their own leads only, as on Leads.
 */
const settle = (promise, fallback) => Promise.resolve(promise).catch(() => fallback);

export function deskPermissions(user) {
  return {
    leads: userCan(user, "leads.read"),
    bookings: userCan(user, "bookings.read"),
    partners: userCan(user, "partners.read"),
    catalogue: userCan(user, "catalogue.read"),
  };
}

export async function loadDesk(user) {
  const can = deskPermissions(user);
  const seesTrips = can.catalogue || can.bookings;
  const ownOnly = !userCan(user, "team.read");

  const [leads, bookings, holds, trips, agents, board, reviews] = await Promise.all([
    can.leads ? settle(listRecords("leads"), []) : [],
    can.bookings ? settle(listBookings(), []) : [],
    can.bookings ? settle(listRecords("seatHolds"), []) : [],
    seesTrips ? settle(getTrips({ includeUnpublished: true }), []) : [],
    can.partners ? settle(listAgents(), []) : [],
    can.partners ? settle(assignmentBoard(), []) : [],
    can.partners ? settle(pendingReviewCount(), 0) : 0,
  ]);

  return {
    can,
    seesTrips,
    leads: ownOnly ? leads.filter((l) => !l.ownerId || l.ownerId === user.id) : leads,
    // The same scope as the Bookings screen: a salesperson sees their own.
    bookings: visibleBookings(user, bookings),
    holds,
    trips,
    agents,
    board,
    reviews,
  };
}
