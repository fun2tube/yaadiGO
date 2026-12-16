import "server-only";

import { listBookings } from "@/lib/cms/bookings";
import { agentLedger } from "@/lib/marketplace/ledger";
import { leadMarket } from "@/lib/marketplace/lead-sales";
import { agentForRequest } from "@/lib/partners/techyaadi";

/**
 * /api/v1: what an agent's own system (the TechYaadi CRM) reads about their
 * YaadiGo business. Money is in paise, times are ISO, and nothing about any
 * other agent is ever in a response.
 */

const json = (body, status = 200) =>
  Response.json(body, { status, headers: { "Cache-Control": "no-store" } });

/** Runs `fn(agent, url)` for a request with a valid key. */
export async function v1(request, fn) {
  try {
    const agent = await agentForRequest(request);
    if (!agent) return json({ error: "unauthorised", message: "Send a live API key as: Authorization: Bearer yg_…" }, 401);
    return json(await fn(agent, new URL(request.url)));
  } catch (error) {
    console.error("[api/v1]", error);
    return json({ error: "server_error", message: "Something went wrong on our side. Please try again." }, 500);
  }
}

export const v1Me = (agent) => ({
  id: agent.id,
  businessName: agent.businessName,
  contactName: agent.contactName,
  email: agent.email,
  phone: agent.phone,
  commissionBps: agent.commissionBps,
  status: agent.status,
});

export async function v1Bookings(agent) {
  const [ledger, all] = await Promise.all([agentLedger(agent.id), listBookings()]);
  const contact = new Map(all.map((b) => [b.id, b]));
  const bookings = [];
  for (const e of ledger.entries) {
    for (const r of e.statement.rows) {
      const b = contact.get(r.id) ?? {};
      bookings.push({
        id: r.id,
        reference: r.reference,
        status: r.status,
        name: r.name,
        phone: b.phone ?? null,
        email: b.email ?? null,
        travellers: r.travellers,
        trip: { slug: e.tripSlug, title: e.tripTitle },
        departure: { id: e.departure.id, start: e.departure.start ?? null, end: e.departure.end ?? null },
        totalPaise: r.total,
        paidToYaadigoPaise: r.collected,
        payDirectToYouPaise: r.direct,
        yourShareOfPaidPaise: r.net,
        updatedAt: b.updatedAt ?? null,
      });
    }
  }
  return { bookings };
}

export async function v1Payouts(agent) {
  const ledger = await agentLedger(agent.id);
  return {
    payouts: ledger.payouts.map((p) => ({
      id: p.id,
      amountPaise: Number(p.amountPaise),
      tripSlug: p.tripSlug,
      departureId: p.departureId,
      reference: p.reference,
      paidOn: p.paidOn ?? null,
      createdAt: p.createdAt,
    })),
    totals: ledger.totals,
  };
}

export async function v1Leads(agent) {
  const { bought, balance } = await leadMarket(agent);
  return {
    creditBalance: balance,
    leads: bought.map(({ purchase, listing, contact }) => ({
      id: purchase.id,
      boughtAt: purchase.createdAt,
      destination: listing.destination,
      request: listing.request,
      priceCredits: purchase.priceCredits,
      progress: purchase.progress,
      creditedBack: Boolean(purchase.creditedAt),
      contact,
    })),
  };
}
