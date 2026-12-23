/**
 * "Needs you today" — the admin home, worked out from plain data.
 *
 * Every item is something a person has to DO, with the count, the one line
 * that says why it matters, and the screen where it gets done. A number with
 * no action behind it is left off: the desk stopped opening the old overview
 * because half of it was totals nobody could act on.
 *
 * Pure and client-safe so it can be tested without a database; the loader in
 * lib/admin/dashboard.js gathers the inputs and gates them by permission.
 */

import { openCancelRequest } from "@/lib/crm/cancel-shared";

const HOUR = 3_600_000;
const DAY = 24 * HOUR;

/** How soon a hold counts as "about to lapse". Holds run 48 h (inventory.js). */
export const HOLD_WARNING_HOURS = 12;

/** A seat request older than this is in red: the customer is likely shopping elsewhere. */
export const STALE_REQUEST_HOURS = 24;

/** A departure this close and under half full gets an early warning. */
export const SLOW_FILL_DAYS = 21;

/** Most urgent first. Equal tones keep the order they were written in. */
const TONE_ORDER = { danger: 0, warn: 1, info: 2, good: 3, muted: 4 };

const plural = (n, one, many) => (n === 1 ? one : many);

const timeOf = (value) => {
  const t = new Date(value ?? NaN).getTime();
  return Number.isFinite(t) ? t : null;
};

/** "3 h", "2 d" — how long something has been waiting, for a hint line. */
export function waited(from, now) {
  const t = timeOf(from);
  if (t === null) return null;
  const hours = Math.max(0, Math.floor((now - t) / HOUR));
  if (hours < 1) return "under an hour";
  if (hours < 48) return `${hours} h`;
  return `${Math.floor(hours / 24)} d`;
}

/** Oldest-first copy, by the first date field present. */
function oldestFirst(rows, ...fields) {
  const when = (row) => fields.map((f) => timeOf(row[f])).find((t) => t !== null) ?? Infinity;
  return [...rows].sort((a, b) => when(a) - when(b));
}

/**
 * @param data.can        { leads, bookings, partners, catalogue } — what this person may open
 * @param data.leads      lead records
 * @param data.bookings   booking records
 * @param data.holds      seat-hold records
 * @param data.trips      catalogue trips with live departure state (getTrips)
 * @param data.board      assignmentBoard() rows: { slug, title, status, main }
 * @param data.agents     listAgents() rows: { status, kyc: { waiting } }
 * @param data.reviews    departure changes waiting for review (count)
 * @returns {{ items: object[], clear: string[] }} items to act on, and the
 *          checks that came back empty (shown as "all clear", so a quiet board
 *          reads as checked, not broken)
 */
/** "28 Dec" from an ISO date, read as a calendar day. */
function shortDate(value) {
  const day = String(value ?? "").slice(0, 10);
  const date = new Date(`${day}T00:00:00Z`);
  return Number.isNaN(date.getTime()) ? day : date.toLocaleDateString("en-IN", { day: "numeric", month: "short", timeZone: "UTC" });
}

export function attentionItems(data, { now = Date.now() } = {}) {
  const can = data.can ?? {};
  const items = [];
  const clear = [];
  const add = (item) => (item.count > 0 ? items.push(item) : clear.push(item.clearLabel));

  if (can.bookings) {
    const bookings = data.bookings ?? [];
    const requested = oldestFirst(
      // Someone on the payment page right now is not a request to confirm.
      bookings.filter((b) => b.status === "requested" && b.source !== "checkout"),
      "createdAt"
    );
    const oldest = requested[0];
    const stale = oldest && now - (timeOf(oldest.createdAt) ?? now) > STALE_REQUEST_HOURS * HOUR;
    add({
      key: "requests",
      tone: stale ? "danger" : "warn",
      count: requested.length,
      title: plural(requested.length, "seat request to confirm", "seat requests to confirm"),
      hint: oldest
        ? `${oldest.name ?? "A customer"} has waited ${waited(oldest.createdAt, now)}`
        : null,
      href: "/admin/bookings",
      action: "Confirm seats",
      clearLabel: "Seat requests",
    });

    const expiring = oldestFirst(
      (data.holds ?? []).filter((h) => {
        const ends = timeOf(h.expiresAt);
        return h.status === "active" && ends !== null && ends > now && ends - now <= HOLD_WARNING_HOURS * HOUR;
      }),
      "expiresAt"
    );
    const first = expiring[0];
    add({
      key: "holds",
      tone: "danger",
      count: expiring.length,
      title: plural(expiring.length, "hold runs out soon", "holds run out soon"),
      hint: first
        ? `${first.name}'s ${first.seats} ${plural(first.seats, "seat goes", "seats go")} back on sale in ${waited(now, timeOf(first.expiresAt))}`
        : null,
      href: "/admin/departures",
      action: "Book or release",
      clearLabel: "Seat holds",
    });

    const asked = oldestFirst(bookings.filter((b) => openCancelRequest(b)).map((b) => ({ ...b, askedAt: b.cancellation.requestedAt })), "askedAt");
    add({
      key: "cancel-requests",
      tone: "danger",
      count: asked.length,
      title: plural(asked.length, "customer wants to cancel", "customers want to cancel"),
      hint: asked[0] ? `${asked[0].name ?? "A customer"} asked ${waited(asked[0].askedAt, now)} ago` : null,
      href: asked.length === 1 ? `/admin/bookings/${asked[0].id}#cancel` : "/admin/bookings?tab=cancel",
      action: "Answer",
      clearLabel: "Cancel requests",
    });

    // A discount can sit in `collected`, so this is a nudge; Payments has the exact sums.
    const refunds = bookings.filter((b) => b.status === "cancelled" && b.cancellation && (b.collected ?? 0) > (b.cancellation.keep ?? 0));
    const back = refunds.reduce((sum, b) => sum + (b.collected - (b.cancellation.keep ?? 0)), 0);
    add({
      key: "refunds",
      tone: "danger",
      count: refunds.length,
      title: plural(refunds.length, "refund to send", "refunds to send"),
      hint: refunds.length ? `₹${back.toLocaleString("en-IN")} to go back on cancelled bookings` : null,
      href: "/admin/bookings?tab=cancel",
      action: "Send refund",
      clearLabel: "Refunds",
    });

    const unpaid = bookings.filter((b) => b.status === "confirmed");
    const owed = unpaid.reduce((sum, b) => sum + (Number(b.advance) || 0), 0);
    add({
      key: "unpaid",
      tone: "warn",
      count: unpaid.length,
      title: plural(unpaid.length, "booking without its advance", "bookings without their advance"),
      hint: owed > 0 ? `₹${owed.toLocaleString("en-IN")} still to come in` : null,
      href: "/admin/bookings",
      action: "Send reminder",
      clearLabel: "Advances",
    });
  }

  if (can.partners) {
    add({
      key: "reviews",
      tone: "info",
      count: Number(data.reviews) || 0,
      title: plural(Number(data.reviews) || 0, "departure to review", "departures to review"),
      hint: "Agents' new dates and price changes wait for you before going live",
      href: "/admin/partners/review",
      action: "Review",
      clearLabel: "Departure reviews",
    });

    const agents = data.agents ?? [];
    const papers = agents.reduce((sum, a) => sum + (Number(a.kyc?.waiting) || 0), 0);
    const withPapers = agents.filter((a) => (Number(a.kyc?.waiting) || 0) > 0);
    add({
      key: "papers",
      tone: "info",
      count: papers,
      title: plural(papers, "agent paper to check", "agent papers to check"),
      hint: withPapers.length
        ? `From ${withPapers.slice(0, 2).map((a) => a.businessName).join(" and ")}${withPapers.length > 2 ? ` and ${withPapers.length - 2} more` : ""}`
        : null,
      href: "/admin/partners?status=applied",
      action: "Check papers",
      clearLabel: "Agent papers",
    });

    const live = (data.board ?? []).filter((t) => t.status === "published" && !t.main);
    add({
      key: "no-agent",
      tone: live.length ? "warn" : "muted",
      count: live.length,
      title: plural(live.length, "live trip without an agent", "live trips without an agent"),
      hint: live.length ? live.slice(0, 2).map((t) => t.title).join(", ") + (live.length > 2 ? "…" : "") : null,
      href: "/admin/partners/assign",
      action: "Assign",
      clearLabel: "Trip agents",
    });
  }

  if (can.catalogue || can.bookings) {
    const upcoming = (data.trips ?? []).flatMap((trip) =>
      (trip.departures ?? []).map((d) => ({ trip, d }))
    );

    const atRisk = upcoming.filter(({ d }) => d.atRisk);
    add({
      key: "at-risk",
      tone: "warn",
      count: atRisk.length,
      title: plural(atRisk.length, "departure short of its group", "departures short of their group"),
      hint: atRisk[0]
        ? `${atRisk[0].trip.title}: ${atRisk[0].d.booked} of ${atRisk[0].d.minToRun} needed`
        : null,
      href: "/admin/departures",
      action: "Push or merge",
      clearLabel: "Minimum groups",
    });

    // Early warning: leaving within three weeks and under half full, while
    // there is still time to push it. Short-of-minimum ones are above already.
    const slow = upcoming.filter(({ d }) => {
      const start = timeOf(`${String(d.start).slice(0, 10)}T00:00:00Z`);
      const capacity = d.capacity ?? 0;
      const taken = (d.booked ?? 0) + (d.held ?? 0) + (d.blocked ?? 0);
      return (
        start !== null && start > now && start - now <= SLOW_FILL_DAYS * DAY &&
        capacity > 0 && taken / capacity < 0.5 && !d.atRisk &&
        !["cancelled", "completed", "closed", "soldout"].includes(d.status)
      );
    });
    add({
      key: "slow",
      tone: "warn",
      count: slow.length,
      title: plural(slow.length, "departure filling slowly", "departures filling slowly"),
      hint: slow[0]
        ? `${slow[0].trip.title}: ${(slow[0].d.booked ?? 0) + (slow[0].d.held ?? 0)} of ${slow[0].d.capacity} seats, leaves ${shortDate(slow[0].d.start)}`
        : null,
      href: "/admin/departures",
      action: "Push it",
      clearLabel: "Departure pace",
    });

    const filling = upcoming.filter(({ d }) => d.status === "filling");
    add({
      key: "filling",
      tone: "good",
      count: filling.length,
      title: plural(filling.length, "batch nearly full", "batches nearly full"),
      hint: filling[0] ? `${filling[0].trip.title}: ${filling[0].d.seatsLeft} left` : null,
      href: "/admin/departures",
      action: "Open waitlist",
      clearLabel: "Last seats",
    });

    const noDates = (data.trips ?? []).filter((t) => t.published !== false && t.departureCount === 0);
    add({
      key: "no-dates",
      tone: "muted",
      count: noDates.length,
      title: plural(noDates.length, "listed trip with no dates to book", "listed trips with no dates to book"),
      hint: noDates[0] ? `${noDates[0].title}${noDates.length > 1 ? ` and ${noDates.length - 1} more` : ""}` : null,
      href: "/admin/trips",
      action: "Add dates",
      clearLabel: "Bookable dates",
    });
  }

  if (can.leads) {
    const fresh = oldestFirst(
      (data.leads ?? []).filter((l) => (l.status ?? "new") === "new"),
      "receivedAt",
      "createdAt"
    );
    const oldest = fresh[0];
    add({
      key: "leads",
      tone: "info",
      count: fresh.length,
      title: plural(fresh.length, "new lead to call", "new leads to call"),
      hint: oldest ? `${oldest.name ?? "Oldest"} has waited ${waited(oldest.receivedAt ?? oldest.createdAt, now)}` : null,
      href: "/admin/leads?stage=new",
      action: "Start calling",
      clearLabel: "New leads",
    });
  }

  items.sort((a, b) => (TONE_ORDER[a.tone] ?? 9) - (TONE_ORDER[b.tone] ?? 9));
  return { items, clear };
}

/**
 * The next two weeks of departures, soonest first, with how full each is —
 * the strip that tells you on a Monday which weekends are going to run.
 */
export function upcomingDepartures(trips, { now = Date.now(), days = 14 } = {}) {
  const until = now + days * DAY;
  return (trips ?? [])
    .flatMap((trip) =>
      (trip.departures ?? [])
        .filter((d) => {
          const start = timeOf(`${String(d.start).slice(0, 10)}T00:00:00Z`);
          return (
            start !== null &&
            start + DAY > now &&
            start <= until &&
            d.status !== "cancelled" &&
            d.status !== "completed"
          );
        })
        .map((d) => {
          const taken = (d.booked ?? 0) + (d.held ?? 0) + (d.blocked ?? 0);
          return {
            id: `${trip.slug}:${d.id}`,
            departureId: d.id,
            tripSlug: trip.slug,
            tripTitle: trip.title,
            start: d.start,
            end: d.end,
            capacity: d.capacity ?? 0,
            taken,
            seatsLeft: d.seatsLeft ?? 0,
            fill: d.capacity ? Math.min(1, taken / d.capacity) : 0,
            status: d.status,
            guaranteed: Boolean(d.guaranteed),
            atRisk: Boolean(d.atRisk),
          };
        })
    )
    .sort((a, b) => String(a.start).localeCompare(String(b.start)));
}
