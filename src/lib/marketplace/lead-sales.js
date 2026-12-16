import "server-only";

import { and, count, desc, eq, inArray, isNull, sql } from "drizzle-orm";
import { requireDb } from "@/db";
import { agentWallet, agents, leadListings, leadPurchases, tripAgents, trips } from "@/db/schema";
import { getLead, addNote } from "@/lib/crm/leads";
import { emit } from "@/lib/crm/events";
import { PartnerError, logActivity } from "@/lib/partners/agents";
import {
  CREDIT_REASONS,
  DEFAULT_MAX_BUYERS,
  PROGRESS,
  buyState,
  canClaimCredit,
  firstLookHours,
  maskContacts,
} from "@/lib/marketplace/leads-shared";

/**
 * Selling custom-trip enquiries to agents (plan, "Custom-trip leads").
 *
 * Staff choose "Sell as lead" on an enquiry no YaadiGo trip fits. Agents see
 * the request with a first name only and how many have bought it; buying
 * spends wallet credits and unlocks the contact. Up to `maxBuyers` agents buy
 * each lead. A bad lead reported within 48 hours is credited back at once.
 * There is no commission on custom trips: the lead price is the whole fee.
 */

const toInt = (value) => {
  const n = Number(value);
  return Number.isInteger(n) ? n : NaN;
};

// ---------------------------------------------------------------------------
// Wallet
// ---------------------------------------------------------------------------

export async function walletBalance(agentId, db = requireDb()) {
  const [row] = await db
    .select({ total: sql`coalesce(sum(${agentWallet.credits}), 0)`.mapWith(Number) })
    .from(agentWallet)
    .where(eq(agentWallet.agentId, agentId));
  return row?.total ?? 0;
}

export async function walletEntries(agentId, { limit = 30 } = {}) {
  const db = requireDb();
  const rows = await db
    .select()
    .from(agentWallet)
    .where(eq(agentWallet.agentId, agentId))
    .orderBy(desc(agentWallet.createdAt))
    .limit(limit);
  return rows.map((r) => ({ ...r, paidPaise: r.paidPaise == null ? null : Number(r.paidPaise) }));
}

/**
 * Credits bought by an agent who paid YaadiGo outside the app (bank or UPI).
 * Staff record it with the reference; a bonus, when YaadiGo gives one, is a
 * separate entry so the paid amount always matches the credits paid for.
 */
export async function addCredits(agentId, input, { by }) {
  const paid = toInt(input.paid);
  const bonus = input.bonus === undefined || input.bonus === "" ? 0 : toInt(input.bonus);
  if (!(paid > 0)) throw new PartnerError("Enter the rupees the agent paid.");
  if (!(bonus >= 0)) throw new PartnerError("Bonus credits must be a whole number, or empty.");
  if (bonus > paid) throw new PartnerError("A bonus bigger than the payment looks like a typing slip.");
  const reference = String(input.reference ?? "").trim().slice(0, 80);
  if (reference.length < 4) throw new PartnerError("Add the payment reference (UTR) so it can be traced.");

  const db = requireDb();
  return db.transaction(async (tx) => {
    const [agent] = await tx.select({ id: agents.id, status: agents.status }).from(agents).where(eq(agents.id, agentId)).for("update");
    if (!agent) throw new PartnerError("No such agent.", 404);
    if (agent.status === "removed") throw new PartnerError("This agent has been removed.");
    await tx.insert(agentWallet).values({
      agentId,
      credits: paid,
      kind: "topup",
      paidPaise: BigInt(paid * 100),
      reference,
      recordedByName: by,
    });
    if (bonus > 0) {
      await tx.insert(agentWallet).values({ agentId, credits: bonus, kind: "bonus", reference, recordedByName: by });
    }
    await logActivity(tx, agentId, "credits.added", { actorName: by, note: `${paid + bonus} credits · ${reference}` });
    return { balance: await walletBalance(agentId, tx) };
  });
}

// ---------------------------------------------------------------------------
// Listing (staff)
// ---------------------------------------------------------------------------

/** Agents running a live trip whose destination matches, for the first look. */
export async function firstLookCandidates(destination) {
  const words = String(destination ?? "")
    .toLowerCase()
    .split(/[^a-z]+/)
    .filter((w) => w.length > 2);
  if (!words.length) return [];
  const db = requireDb();
  const rows = await db
    .select({
      agentId: agents.id,
      businessName: agents.businessName,
      tripTitle: trips.title,
      tripDestination: trips.destination,
      region: trips.region,
    })
    .from(tripAgents)
    .innerJoin(agents, eq(agents.id, tripAgents.agentId))
    .innerJoin(trips, eq(trips.slug, tripAgents.tripSlug))
    .where(and(eq(tripAgents.role, "main"), eq(tripAgents.status, "active"), isNull(tripAgents.endedAt), eq(agents.status, "approved")));
  const seen = new Set();
  return rows
    .filter((r) => {
      const hay = `${r.tripTitle} ${r.tripDestination ?? ""} ${r.region ?? ""}`.toLowerCase();
      return words.some((w) => hay.includes(w));
    })
    .filter((r) => !seen.has(r.agentId) && seen.add(r.agentId));
}

/** The price used last time, to start the next listing from. */
export async function lastListingPrice() {
  const db = requireDb();
  const [row] = await db.select({ price: leadListings.priceCredits }).from(leadListings).orderBy(desc(leadListings.createdAt)).limit(1);
  return row?.price ?? null;
}

/** The live listing on a lead and who bought it, for the lead screen. */
export async function listingForLead(leadId) {
  const db = requireDb();
  const [listing] = await db
    .select()
    .from(leadListings)
    .where(eq(leadListings.leadId, leadId))
    .orderBy(desc(leadListings.createdAt))
    .limit(1);
  if (!listing) return null;
  const buyers = await db
    .select({
      id: leadPurchases.id,
      agentId: leadPurchases.agentId,
      businessName: agents.businessName,
      progress: leadPurchases.progress,
      creditReason: leadPurchases.creditReason,
      creditedAt: leadPurchases.creditedAt,
      createdAt: leadPurchases.createdAt,
    })
    .from(leadPurchases)
    .innerJoin(agents, eq(agents.id, leadPurchases.agentId))
    .where(eq(leadPurchases.listingId, listing.id))
    .orderBy(leadPurchases.createdAt);
  return { listing, buyers };
}

export async function listLead(leadId, input, { by, now = Date.now() }) {
  const lead = await getLead(leadId);
  if (!lead) throw new PartnerError("No such enquiry.", 404);
  if (lead.bookingId || lead.status === "won") throw new PartnerError("This enquiry already booked with YaadiGo.");
  if (!lead.phone && !lead.email) throw new PartnerError("This enquiry has no phone or email, so there is nothing for an agent to buy.");

  const priceCredits = toInt(input.priceCredits);
  if (!(priceCredits > 0)) throw new PartnerError("Set a price in credits.");
  const maxBuyers = input.maxBuyers === undefined ? DEFAULT_MAX_BUYERS : toInt(input.maxBuyers);
  if (!(maxBuyers >= 1 && maxBuyers <= 10)) throw new PartnerError("Sell to between 1 and 10 agents.");
  const destination = String(input.destination ?? "").trim().slice(0, 120);
  if (destination.length < 2) throw new PartnerError("Say where the trip is to.");
  // Masked again here: staff edit the text, and a number typed back in by
  // mistake would give the lead away for free.
  const request = maskContacts(input.request).slice(0, 1200);
  if (request.length < 10) throw new PartnerError("Describe the trip so agents know what they are buying.");
  const firstName = String(input.firstName ?? "").trim().split(/\s+/)[0].slice(0, 40) || "Traveller";

  let firstLookAgentId = input.firstLookAgentId || null;
  if (firstLookAgentId) {
    const ok = (await firstLookCandidates(destination)).some((c) => c.agentId === firstLookAgentId);
    if (!ok) throw new PartnerError("The first look goes to an agent running a live trip to this destination.");
  }
  const hours = firstLookHours(process.env);
  const firstLookUntil = firstLookAgentId && hours > 0 ? new Date(now + hours * 3_600_000) : null;

  const db = requireDb();
  let listing;
  try {
    [listing] = await db
      .insert(leadListings)
      .values({ leadId, priceCredits, maxBuyers, firstName, destination, request, firstLookAgentId, firstLookUntil, listedByName: by })
      .returning();
  } catch (error) {
    if (String(error?.cause?.code ?? error?.code) === "23505") throw new PartnerError("This enquiry is already for sale.", 409);
    throw error;
  }

  await addNote(leadId, `Listed for agents at ${priceCredits} credits, up to ${maxBuyers} buyers.`, { actor: { name: by } });
  if (firstLookAgentId) {
    await emit("lead.offered", {
      agentId: firstLookAgentId,
      agentMessage: `A new ${destination} enquiry from ${firstName} is yours to look at first${hours ? ` for ${hours} hours` : ""}. Open Leads in your partner app.`,
    }).catch((error) => console.error("[leads] first look not announced", error));
  }
  return listing;
}

export async function withdrawListing(listingId, { by }) {
  const db = requireDb();
  const [row] = await db
    .update(leadListings)
    .set({ status: "withdrawn", updatedAt: new Date() })
    .where(and(eq(leadListings.id, listingId), eq(leadListings.status, "listed")))
    .returning();
  if (!row) throw new PartnerError("That listing isn't for sale any more.", 409);
  await addNote(row.leadId, "Taken off sale to agents. Anyone who bought it keeps it.", { actor: { name: by } });
  return row;
}

// ---------------------------------------------------------------------------
// The market (agents)
// ---------------------------------------------------------------------------

async function buyerCounts(db, ids) {
  if (!ids.length) return new Map();
  const rows = await db
    .select({ listingId: leadPurchases.listingId, n: count() })
    .from(leadPurchases)
    .where(and(inArray(leadPurchases.listingId, ids), isNull(leadPurchases.creditedAt)))
    .groupBy(leadPurchases.listingId);
  return new Map(rows.map((r) => [r.listingId, Number(r.n)]));
}

/** What an agent sees on their Leads tab: for sale, and theirs. */
export async function leadMarket(agent, { now = Date.now() } = {}) {
  const db = requireDb();
  const [listed, mine, balance] = await Promise.all([
    db.select().from(leadListings).where(eq(leadListings.status, "listed")).orderBy(desc(leadListings.createdAt)).limit(60),
    db
      .select({ purchase: leadPurchases, listing: leadListings })
      .from(leadPurchases)
      .innerJoin(leadListings, eq(leadListings.id, leadPurchases.listingId))
      .where(eq(leadPurchases.agentId, agent.id))
      .orderBy(desc(leadPurchases.createdAt)),
    walletBalance(agent.id, db),
  ]);
  const counts = await buyerCounts(db, listed.map((l) => l.id));
  const ownedIds = new Set(mine.map((m) => m.listing.id));

  const forSale = listed
    .filter((l) => !ownedIds.has(l.id))
    .map((listing) => {
      const buyers = counts.get(listing.id) ?? 0;
      return { listing, buyers, state: buyState({ listing, agent, buyers, mine: false, balance, now }) };
    })
    // A lead someone else has first look at is not shown until it opens.
    .filter((x) => !(x.state.opensAt && x.state.opensAt > now))
    .filter((x) => x.state.reason !== "Sold out");

  const bought = await Promise.all(
    mine.map(async ({ purchase, listing }) => {
      const lead = await getLead(listing.leadId);
      return {
        purchase,
        listing,
        contact: purchase.creditedAt ? null : { name: lead?.name, phone: lead?.phone, email: lead?.email },
        canClaim: canClaimCredit(purchase, now),
      };
    })
  );
  return { forSale, bought, balance };
}

export async function buyLead(agentId, listingId, { now = Date.now() } = {}) {
  const db = requireDb();
  const result = await db.transaction(async (tx) => {
    // The agent row first, so two purchases by one agent queue on the wallet;
    // then the listing, so two agents racing for the last share queue on it.
    const [agent] = await tx.select().from(agents).where(eq(agents.id, agentId)).for("update");
    if (!agent) throw new PartnerError("Please sign in again.", 401);
    const [listing] = await tx.select().from(leadListings).where(eq(leadListings.id, String(listingId ?? ""))).for("update");
    if (!listing) throw new PartnerError("That lead isn't on sale.", 404);
    const [mine] = await tx
      .select({ id: leadPurchases.id })
      .from(leadPurchases)
      .where(and(eq(leadPurchases.listingId, listing.id), eq(leadPurchases.agentId, agentId)));
    const buyers = (await buyerCounts(tx, [listing.id])).get(listing.id) ?? 0;
    const balance = await walletBalance(agentId, tx);
    const state = buyState({ listing, agent, buyers, mine: Boolean(mine), balance, now });
    if (state.owned) throw new PartnerError("You already bought this lead.", 409);
    if (!state.ok) throw new PartnerError(state.reason, 409);

    const [purchase] = await tx
      .insert(leadPurchases)
      .values({ listingId: listing.id, agentId, priceCredits: listing.priceCredits })
      .returning();
    await tx.insert(agentWallet).values({
      agentId,
      credits: -listing.priceCredits,
      kind: "purchase",
      purchaseId: purchase.id,
      note: `${listing.destination} lead`,
    });
    await logActivity(tx, agentId, "lead.bought", { actorName: agent.contactName, note: `${listing.destination} · ${listing.priceCredits} credits` });
    return { purchase, listing, agent, buyers: buyers + 1 };
  });

  await addNote(result.listing.leadId, `Bought by ${result.agent.businessName} (${result.buyers} of ${result.listing.maxBuyers}).`, {
    actor: { name: "Partner app" },
  }).catch((error) => console.error("[leads] note not added", error));
  await emit("lead.bought", {
    agentId,
    purchaseId: result.purchase.id,
    summary: `${result.agent.businessName} bought the ${result.listing.destination} lead (${result.buyers} of ${result.listing.maxBuyers})`,
    href: `/admin/leads/${result.listing.leadId}`,
  }).catch((error) => console.error("[leads] purchase not announced", error));
  return result.purchase;
}

export async function setProgress(agentId, purchaseId, progress) {
  if (!PROGRESS.some((p) => p.value === progress)) throw new PartnerError("Pick where you have got to.");
  const db = requireDb();
  const [row] = await db
    .update(leadPurchases)
    .set({ progress, updatedAt: new Date() })
    .where(and(eq(leadPurchases.id, String(purchaseId ?? "")), eq(leadPurchases.agentId, agentId), isNull(leadPurchases.creditedAt)))
    .returning();
  if (!row) throw new PartnerError("That lead isn't yours to update.", 404);
  return row;
}

/** A bad lead reported in time: credited back at once, as the plan says. */
export async function claimCredit(agentId, purchaseId, reason, { now = Date.now() } = {}) {
  if (!CREDIT_REASONS.some((r) => r.value === reason)) throw new PartnerError("Pick what was wrong with the lead.");
  const db = requireDb();
  const done = await db.transaction(async (tx) => {
    const [purchase] = await tx
      .select()
      .from(leadPurchases)
      .where(and(eq(leadPurchases.id, String(purchaseId ?? "")), eq(leadPurchases.agentId, agentId)))
      .for("update");
    if (!purchase) throw new PartnerError("That lead isn't yours.", 404);
    if (!canClaimCredit(purchase, now)) throw new PartnerError("Credit back is only for the first 48 hours, once per lead.", 409);
    const at = new Date(now);
    const [row] = await tx
      .update(leadPurchases)
      .set({ creditReason: reason, creditedAt: at, updatedAt: at })
      .where(eq(leadPurchases.id, purchase.id))
      .returning();
    await tx.insert(agentWallet).values({
      agentId,
      credits: purchase.priceCredits,
      kind: "creditback",
      purchaseId: purchase.id,
      note: CREDIT_REASONS.find((r) => r.value === reason).label,
    });
    await logActivity(tx, agentId, "lead.credited", { note: `${purchase.priceCredits} credits · ${reason}` });
    return row;
  });
  await emit("lead.credited", {
    agentId,
    purchaseId: done.id,
    summary: `An agent got credits back for a lead: ${CREDIT_REASONS.find((r) => r.value === reason).label}`,
  }).catch((error) => console.error("[leads] credit back not announced", error));
  return done;
}
