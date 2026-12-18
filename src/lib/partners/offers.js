import "server-only";

import { and, asc, desc, eq, inArray, isNull } from "drizzle-orm";

import { requireDb } from "@/db";
import { agents, departureChanges, tripAgents, trips } from "@/db/schema";
import { getTrip } from "@/lib/cms/catalogue";
import { withTripLock } from "@/lib/cms/seats";
import { emit } from "@/lib/crm/events";
import { PartnerError, logActivity } from "@/lib/partners/agents";
import { shortDate } from "@/lib/partners/view";
import {
  INSTANT_FIELDS,
  departureFields,
  formatRupees,
  offerFromDeparture,
  reviewedChanges,
} from "@/lib/partners/offers-shared";
import { checkOffer } from "@/lib/partners/offers-check";

export * from "@/lib/partners/offers-shared";
export { checkOffer } from "@/lib/partners/offers-check";

/** Tell the team and the agent; never lets a message failure undo the change. */
async function announce(type, change, { agentMessage, summary } = {}) {
  try {
    const tour = await getTrip(change.tripSlug, { includeUnpublished: true });
    const title = tour?.title ?? change.tripSlug;
    await emit(type, {
      agentId: change.agentId,
      summary: summary?.(title) ?? null,
      agentMessage: agentMessage?.(title) ?? null,
      href: "/admin/partners/review",
    });
  } catch (error) {
    console.error(`[offers] ${type} not announced`, error);
  }
}

/**
 * Departures a partner agent sells, and YaadiGo's review of them
 * (marketplace phase 1, step 2).
 *
 * The main agent on a trip adds dates with seats, a price per sharing type, a
 * booking amount and one of three policies. A new date, or a change to what a
 * traveller pays or agrees to, waits in `departure_changes` until staff
 * approve it; only then does it reach the trip's departures, under the same
 * trip lock every booking takes. Seats, places for YaadiGo, offline sales and
 * the run rules go live at once.
 *
 * Bookings made before a change keep the price and policy they were sold on:
 * a booking copies them when it is made (lib/cms/booking-record.js).
 */

const today = () => new Date().toISOString().slice(0, 10);

/** The fields a reviewed change is allowed to write onto a live departure. */
const REVIEWED_LIVE_FIELDS = ["start", "end", "price", "prices", "bookingAmount", "policy"];

/** The agent's live main assignment on a trip, or a refusal. */
async function mainAssignment(agentId, assignmentId) {
  const db = requireDb();
  const [row] = await db
    .select({
      id: tripAgents.id,
      tripSlug: tripAgents.tripSlug,
      role: tripAgents.role,
      status: tripAgents.status,
      commissionBps: tripAgents.commissionBps,
      commissionFixed: tripAgents.commissionFixed,
      tripTitle: trips.title,
      agentStatus: agents.status,
      businessName: agents.businessName,
    })
    .from(tripAgents)
    .innerJoin(agents, eq(agents.id, tripAgents.agentId))
    .leftJoin(trips, eq(trips.slug, tripAgents.tripSlug))
    .where(and(eq(tripAgents.id, String(assignmentId ?? "")), eq(tripAgents.agentId, agentId), isNull(tripAgents.endedAt)))
    .limit(1);
  if (!row) throw new PartnerError("That trip isn't assigned to you.", 404);
  if (row.agentStatus !== "approved") throw new PartnerError("Your account is paused. Talk to the YaadiGo team.", 403);
  if (row.role !== "main") throw new PartnerError("Only the main agent on a trip sets its departures.", 403);
  if (row.status !== "active") throw new PartnerError("Accept the trip agreement first.", 409);
  return row;
}

function explainChangeConflict(error, start) {
  const text = String(error?.cause?.message ?? error?.message ?? "");
  if (text.includes("departure_changes_one_pending_add")) {
    return new PartnerError(`A new departure on ${start} is already waiting for review.`, 409);
  }
  return error;
}

/** The latest change per departure (or per new start date) that still matters to the agent. */
function openChanges(rows) {
  const seen = new Set();
  const open = [];
  for (const row of rows) {
    const key = row.departureId ?? `add:${row.proposed.start}`;
    if (seen.has(key)) continue;
    seen.add(key);
    if (row.status === "pending" || row.status === "returned") open.push(row);
  }
  return open;
}

// ---------------------------------------------------------------------------
// Partner side
// ---------------------------------------------------------------------------

/**
 * Everything the trip screen shows: the live departures with their seats, and
 * the changes waiting for or sent back from review. Readable by the backup
 * agent too, who may have to step in.
 */
export async function partnerDepartures(agentId, assignmentId) {
  const db = requireDb();
  const [assignment] = await db
    .select({ id: tripAgents.id, tripSlug: tripAgents.tripSlug, role: tripAgents.role, status: tripAgents.status, commissionBps: tripAgents.commissionBps })
    .from(tripAgents)
    .where(and(eq(tripAgents.id, String(assignmentId ?? "")), eq(tripAgents.agentId, agentId), isNull(tripAgents.endedAt)))
    .limit(1);
  if (!assignment) return null;

  const [tour, rows] = await Promise.all([
    getTrip(assignment.tripSlug, { includeUnpublished: true }),
    db
      .select()
      .from(departureChanges)
      .where(eq(departureChanges.tripSlug, assignment.tripSlug))
      .orderBy(desc(departureChanges.createdAt))
      .limit(100),
  ]);
  const changes = openChanges(rows);
  const byDeparture = new Map(changes.filter((c) => c.departureId).map((c) => [c.departureId, c]));

  const departures = (tour?.departures ?? [])
    .filter((d) => d.status !== "cancelled")
    .sort((a, b) => a.start.localeCompare(b.start))
    .map((d) => ({ ...d, change: byDeparture.get(d.id) ?? null }));

  return {
    assignment,
    departures,
    newDates: changes.filter((c) => c.kind === "add").sort((a, b) => a.proposed.start.localeCompare(b.proposed.start)),
  };
}

/** A new date goes to YaadiGo for review. */
export async function proposeDeparture(agentId, assignmentId, input) {
  const assignment = await mainAssignment(agentId, assignmentId);
  const checked = checkOffer(input, { commissionBps: assignment.commissionBps, commissionFixed: assignment.commissionFixed, today: today() });
  if (checked.problems) throw new PartnerError(checked.problems[0]);
  const { offer } = checked;

  const tour = await getTrip(assignment.tripSlug, { includeUnpublished: true });
  if (tour?.departures.some((d) => d.start === offer.start && d.status !== "cancelled")) {
    throw new PartnerError(`There's already a departure on ${offer.start}. Change that one instead.`, 409);
  }

  const db = requireDb();
  let created;
  try {
    created = await db.transaction(async (tx) => {
      const [row] = await tx
        .insert(departureChanges)
        .values({
          tripSlug: assignment.tripSlug,
          agentId,
          kind: "add",
          proposed: offer,
          commissionBps: assignment.commissionBps,
          commissionFixed: assignment.commissionFixed ?? null,
        })
        .returning();
      await logActivity(tx, agentId, "departure.proposed", { tripSlug: assignment.tripSlug, note: offer.start });
      return row;
    });
  } catch (error) {
    throw explainChangeConflict(error, offer.start);
  }
  await announce("departure.submitted", created, {
    summary: (title) => `${assignment.businessName ?? "An agent"} added ${shortDate(offer.start)} on ${title}`,
  });
  return created;
}

/**
 * Change a live departure. Seats and the run rules apply at once; dates,
 * prices, booking amount and policy go to review. Returns which went where.
 */
export async function updateDeparture(agentId, assignmentId, departureId, input) {
  const assignment = await mainAssignment(agentId, assignmentId);
  let offer;
  let before;

  const outcome = await withTripLock(assignment.tripSlug, async ({ departures, states }) => {
    const index = departures.findIndex((d) => d.id === departureId);
    if (index < 0) return { error: "That departure isn't on this trip." };
    const state = states[index];
    if (state.status === "cancelled" || state.status === "completed") {
      return { error: "That departure can't be changed any more." };
    }
    const committed = state.booked + state.held + state.blocked;
    const checked = checkOffer(input, { commissionBps: assignment.commissionBps, commissionFixed: assignment.commissionFixed, today: today(), committed });
    if (checked.problems) return { error: checked.problems[0] };
    offer = checked.offer;
    before = departures[index];

    const next = [...departures];
    next[index] = { ...before, ...Object.fromEntries(INSTANT_FIELDS.map((f) => [f, offer[f]])) };
    return { departures: next };
  });
  if (!outcome.ok) throw new PartnerError(outcome.message, 409);

  const applied = INSTANT_FIELDS.filter((f) => before[f] !== offer[f]);
  const review = reviewedChanges(before, departureFields(offer));
  if (!review.length) return { applied, review };

  const db = requireDb();
  await db.transaction(async (tx) => {
    // A newer proposal replaces the one still waiting.
    await tx
      .update(departureChanges)
      .set({ status: "withdrawn", updatedAt: new Date() })
      .where(
        and(
          eq(departureChanges.tripSlug, assignment.tripSlug),
          eq(departureChanges.departureId, departureId),
          eq(departureChanges.status, "pending")
        )
      );
    await tx.insert(departureChanges).values({
      tripSlug: assignment.tripSlug,
      departureId,
      agentId,
      kind: "edit",
      proposed: offer,
      previous: offerFromDeparture(before),
      commissionBps: assignment.commissionBps,
      commissionFixed: assignment.commissionFixed ?? null,
    });
    await logActivity(tx, agentId, "departure.proposed", { tripSlug: assignment.tripSlug, note: `${before.start}: ${review.join(", ")}` });
  });
  await announce("departure.submitted", { tripSlug: assignment.tripSlug, agentId }, {
    summary: (title) => `${assignment.businessName ?? "An agent"} changed ${review.join(", ")} on ${title}, ${shortDate(before.start)}`,
  });
  return { applied, review };
}

/**
 * Places sold outside YaadiGo, blocked in one tap so they are never sold
 * twice. Cannot block a place that is booked or held on the site.
 */
export async function setOfflineSeats(agentId, assignmentId, departureId, count) {
  const assignment = await mainAssignment(agentId, assignmentId);
  const blocked = Number(count);
  if (!Number.isInteger(blocked) || blocked < 0) throw new PartnerError("Enter how many places you sold offline.");

  const outcome = await withTripLock(assignment.tripSlug, async ({ departures, states }) => {
    const index = departures.findIndex((d) => d.id === departureId);
    if (index < 0) return { error: "That departure isn't on this trip." };
    const state = states[index];
    if (!state.bookable && state.status !== "soldout") return { error: "Bookings on that departure have closed." };
    const free = state.capacity - state.booked - state.held;
    if (blocked > free) {
      return { error: `Only ${free} ${free === 1 ? "place is" : "places are"} free to block on that departure.` };
    }
    const next = [...departures];
    next[index] = { ...departures[index], blocked };
    return { departures: next, value: { blocked, seatsLeft: free - blocked } };
  });
  if (!outcome.ok) throw new PartnerError(outcome.message, 409);
  return outcome.value;
}

export async function withdrawChange(agentId, changeId) {
  const db = requireDb();
  const [row] = await db
    .update(departureChanges)
    .set({ status: "withdrawn", updatedAt: new Date() })
    .where(and(eq(departureChanges.id, String(changeId ?? "")), eq(departureChanges.agentId, agentId), eq(departureChanges.status, "pending")))
    .returning();
  if (!row) throw new PartnerError("That change isn't waiting for review any more.", 409);
  return row;
}

// ---------------------------------------------------------------------------
// Staff side
// ---------------------------------------------------------------------------

/** Waiting changes, oldest first, with the agent and the departure as it is now. */
export async function reviewQueue() {
  const db = requireDb();
  const rows = await db
    .select({
      change: departureChanges,
      businessName: agents.businessName,
      contactName: agents.contactName,
      tripTitle: trips.title,
    })
    .from(departureChanges)
    .innerJoin(agents, eq(agents.id, departureChanges.agentId))
    .leftJoin(trips, eq(trips.slug, departureChanges.tripSlug))
    .where(eq(departureChanges.status, "pending"))
    .orderBy(asc(departureChanges.createdAt));

  const slugs = [...new Set(rows.map((r) => r.change.tripSlug))];
  const tours = new Map(
    await Promise.all(slugs.map(async (slug) => [slug, await getTrip(slug, { includeUnpublished: true })]))
  );

  return rows.map(({ change, ...who }) => ({
    ...change,
    ...who,
    live: change.departureId ? (tours.get(change.tripSlug)?.departures.find((d) => d.id === change.departureId) ?? null) : null,
  }));
}

export async function pendingReviewCount() {
  const db = requireDb();
  const rows = await db.select({ id: departureChanges.id }).from(departureChanges).where(eq(departureChanges.status, "pending"));
  return rows.length;
}

/** A unique, readable id for a new departure: the trip and its start day. */
function newDepartureId(slug, start, taken) {
  const base = `${slug}-${start}`;
  let id = base;
  for (let n = 2; taken.has(id); n += 1) id = `${base}-${n}`;
  return id;
}

/**
 * Approve a change: it goes live on the trip under the trip lock. Checked
 * again against today and the seats booked now, because a change can wait
 * days for review and the world moves on.
 */
export async function approveChange(changeId, { by }) {
  const db = requireDb();
  const [change] = await db
    .select()
    .from(departureChanges)
    .where(and(eq(departureChanges.id, String(changeId ?? "")), eq(departureChanges.status, "pending")))
    .limit(1);
  if (!change) throw new PartnerError("That change isn't waiting for review any more.", 409);

  let departureId = change.departureId;
  const outcome = await withTripLock(change.tripSlug, async ({ departures, states }) => {
    if (change.kind === "add") {
      if (departures.some((d, i) => d.start === change.proposed.start && states[i].status !== "cancelled")) {
        return { error: `The trip already has a departure on ${change.proposed.start}.` };
      }
      const checked = checkOffer(change.proposed, { commissionBps: change.commissionBps, commissionFixed: change.commissionFixed, today: today() });
      if (checked.problems) return { error: checked.problems[0] };
      departureId = newDepartureId(change.tripSlug, checked.offer.start, new Set(departures.map((d) => d.id)));
      return { departures: [...departures, { id: departureId, agentId: change.agentId, ...departureFields(checked.offer) }] };
    }

    const index = departures.findIndex((d) => d.id === change.departureId);
    if (index < 0) return { error: "That departure is no longer on the trip." };
    const current = departures[index];
    const state = states[index];
    if (departures.some((d, i) => i !== index && d.start === change.proposed.start && states[i].status !== "cancelled")) {
      return { error: `The trip already has another departure on ${change.proposed.start}.` };
    }
    // Seats may have moved since the proposal; only the reviewed fields are applied.
    const merged = { ...change.proposed, ...Object.fromEntries(INSTANT_FIELDS.map((f) => [f, current[f] ?? change.proposed[f]])) };
    const checked = checkOffer(merged, {
      commissionBps: change.commissionBps,
      commissionFixed: change.commissionFixed,
      today: today(),
      committed: state.booked + state.held + state.blocked,
    });
    if (checked.problems) return { error: checked.problems[0] };
    const fields = departureFields(checked.offer);
    const next = [...departures];
    next[index] = { ...current, ...Object.fromEntries(REVIEWED_LIVE_FIELDS.map((f) => [f, fields[f]])) };
    return { departures: next };
  });
  if (!outcome.ok) throw new PartnerError(outcome.message, 409);

  const approved = await db.transaction(async (tx) => {
    const [row] = await tx
      .update(departureChanges)
      .set({ status: "approved", departureId, reviewedByName: by ?? null, reviewedAt: new Date(), updatedAt: new Date() })
      .where(and(eq(departureChanges.id, change.id), eq(departureChanges.status, "pending")))
      .returning();
    await logActivity(tx, change.agentId, "departure.approved", {
      actorName: by,
      tripSlug: change.tripSlug,
      note: `${shortDate(change.proposed.start)} · from ${formatRupees(departureFields(change.proposed).price)}`,
    });
    return row;
  });
  await announce("departure.approved", change, {
    agentMessage: (title) =>
      change.kind === "add"
        ? `${title}, ${shortDate(change.proposed.start)} is live on YaadiGo and open for booking.`
        : `Your changes to ${title}, ${shortDate(change.proposed.start)} are live on YaadiGo.`,
  });
  return approved;
}

/** Send a change back to the agent with the reason. */
export async function returnChange(changeId, { by, note }) {
  const reason = String(note ?? "").trim();
  if (reason.length < 3) throw new PartnerError("Tell the agent what to change.");
  const db = requireDb();
  const returned = await db.transaction(async (tx) => {
    const [row] = await tx
      .update(departureChanges)
      .set({ status: "returned", note: reason.slice(0, 500), reviewedByName: by ?? null, reviewedAt: new Date(), updatedAt: new Date() })
      .where(and(eq(departureChanges.id, String(changeId ?? "")), eq(departureChanges.status, "pending")))
      .returning();
    if (!row) throw new PartnerError("That change isn't waiting for review any more.", 409);
    await logActivity(tx, row.agentId, "departure.returned", { actorName: by, tripSlug: row.tripSlug, note: reason.slice(0, 500) });
    return row;
  });
  await announce("departure.returned", returned, {
    agentMessage: (title) =>
      `YaadiGo sent back ${title}, ${shortDate(returned.proposed?.start)}: ${reason.slice(0, 300)} Change it in your partner app and send it again.`,
  });
  return returned;
}

/** Changes for these trips, newest first: the history under a departure. */
export async function changeHistory(tripSlugs) {
  if (!tripSlugs.length) return [];
  const db = requireDb();
  return db
    .select()
    .from(departureChanges)
    .where(inArray(departureChanges.tripSlug, tripSlugs))
    .orderBy(desc(departureChanges.createdAt))
    .limit(200);
}
