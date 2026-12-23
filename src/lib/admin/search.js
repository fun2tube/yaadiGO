import "server-only";
import { seesEveryLead, userCan } from "@/lib/crm/schema";
import { filterLeads } from "@/lib/crm/workspace";
import { listBookingsFor } from "@/lib/cms/bookings";
import { getTrips } from "@/lib/cms/catalogue";
import { listAgents } from "@/lib/partners/agents";
import { rankMatches } from "@/lib/admin/search-shared";

const PER_KIND = 5;

/**
 * One box that finds a lead, a booking, a trip or an agent by whatever the
 * desk has in front of them: a name, a phone number, a booking reference.
 *
 * Each kind is searched only if this person may open it, and leads keep the
 * same owner scope as the Leads screen — search is not a side door.
 */
export async function searchAdmin(user, query) {
  const q = String(query ?? "").trim().slice(0, 80);
  if (q.length < 2) return [];

  const jobs = [];

  if (userCan(user, "leads.read")) {
    jobs.push(
      filterLeads({ scopeToOwner: seesEveryLead(user) ? null : user.id, search: q }).then(({ leads }) =>
        leads.slice(0, PER_KIND).map((lead) => ({
          kind: "Lead",
          id: lead.id,
          title: lead.name ?? "Unnamed lead",
          detail: [lead.destination, lead.phone].filter(Boolean).join(" · "),
          href: `/admin/leads/${lead.id}`,
        }))
      )
    );
  }

  if (userCan(user, "bookings.read")) {
    jobs.push(
      listBookingsFor(user).then((bookings) =>
        rankMatches(q, bookings, (b) => [b.reference, b.name, b.phone, b.tripTitle])
          .slice(0, PER_KIND)
          .map((b) => ({
            kind: "Booking",
            id: b.id,
            title: `${b.reference ?? "Booking"} · ${b.name ?? "Customer"}`,
            detail: b.tripTitle ?? "",
            href: `/admin/bookings/${b.id}`,
          }))
      )
    );
  }

  if (userCan(user, "catalogue.read")) {
    jobs.push(
      getTrips({ includeUnpublished: true }).then((trips) =>
        rankMatches(q, trips, (t) => [t.title, t.destination, t.region, t.slug])
          .slice(0, PER_KIND)
          .map((t) => ({
            kind: "Trip",
            id: t.slug,
            title: t.title,
            detail: [t.region ?? t.destination, t.nextDeparture].filter(Boolean).join(" · "),
            href: `/admin/trips/${t.slug}`,
          }))
      )
    );
  }

  if (userCan(user, "partners.read")) {
    jobs.push(
      listAgents().then((agents) =>
        rankMatches(q, agents, (a) => [a.businessName, a.contactName, a.phone, a.email, a.city])
          .slice(0, PER_KIND)
          .map((a) => ({
            kind: "Agent",
            id: a.id,
            title: a.businessName,
            detail: [a.contactName, a.city].filter(Boolean).join(" · "),
            href: `/admin/partners/${a.id}`,
          }))
      )
    );
  }

  // One slow or failing source should not blank the whole box.
  const settled = await Promise.allSettled(jobs);
  return settled.flatMap((result) => (result.status === "fulfilled" ? result.value : []));
}
