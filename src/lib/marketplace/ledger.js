import "server-only";

import { and, desc, eq, ne } from "drizzle-orm";
import { requireDb } from "@/db";
import { agentPayouts, agents } from "@/db/schema";
import { getTrip } from "@/lib/cms/catalogue";
import { listBookings } from "@/lib/cms/bookings";
import { listRecords } from "@/lib/cms/records";
import { SEAT_HOLDS } from "@/lib/cms/seats";
import { PartnerError, assignmentsForAgent, getAgent, logActivity } from "@/lib/partners/agents";
import { taxRatesFrom } from "@/lib/partners/payout-tax";
import { emit } from "@/lib/crm/events";
import { shortDate } from "@/lib/partners/view";
import { departureStatement, feeRecognitionLines, inr, paise, releaseSettings, trancheFees } from "@/lib/marketplace/ledger-shared";
import { post as postJournal } from "@/lib/marketplace/journal";
import { ledgerEntries } from "@/db/schema";

/**
 * The partner ledger: for every departure an agent runs, what travellers paid,
 * what YaadiGo keeps, what the agent is owed and when, and what has been sent.
 * Owed is derived (ledger-shared.js); sent is the agent_payouts table.
 */

const today = () => new Date().toISOString().slice(0, 10);

/** The fee each booking was sold at: the checkout's snapshot first. */
async function commissionByBooking() {
  const holds = (await listRecords(SEAT_HOLDS)) ?? [];
  return new Map(
    holds
      .filter((h) => h.kind === "checkout" && (h.commissionBps || h.commissionFixed))
      .map((h) => [h.bookingId, { commissionBps: h.commissionBps, commissionFixed: h.commissionFixed ?? null }])
  );
}

async function payoutsFor(agentId) {
  const db = requireDb();
  return db.select().from(agentPayouts).where(eq(agentPayouts.agentId, agentId)).orderBy(desc(agentPayouts.paidOn));
}

function paidOut(payouts, tripSlug, departureId) {
  const sum = { before: 0, after: 0 };
  for (const p of payouts) {
    if (p.tripSlug === tripSlug && p.departureId === departureId) sum[p.tranche] += Number(p.amountPaise);
  }
  return sum;
}

/** Every departure this agent runs, newest first, with its money. */
export async function agentLedger(agentId, { now = today() } = {}) {
  const agent = await getAgent(agentId);
  if (!agent) return null;
  const [assignments, bookings, commissions, payouts] = await Promise.all([
    assignmentsForAgent(agentId, { includeEnded: true }),
    listBookings(),
    commissionByBooking(),
    payoutsFor(agentId),
  ]);
  const rates = taxRatesFrom(process.env);
  const settings = releaseSettings(process.env);

  const slugs = [...new Set(assignments.map((a) => a.tripSlug))];
  const entries = [];
  for (const slug of slugs) {
    const trip = await getTrip(slug, { includeUnpublished: true });
    if (!trip) continue;
    // The commission today, for bookings made before checkouts kept their own.
    const current = assignments.find((a) => a.tripSlug === slug && !a.endedAt) ?? assignments.find((a) => a.tripSlug === slug);
    for (const departure of trip.departures.filter((d) => d.agentId === agentId)) {
      const here = bookings
        .filter((b) => b.tripSlug === slug && b.departureId === departure.id)
        .map((b) => ({
          ...b,
          ...(commissions.get(b.id) ?? { commissionBps: current?.commissionBps, commissionFixed: current?.commissionFixed ?? null }),
        }));
      const statement = departureStatement({
        departure,
        bookings: here,
        rates,
        gstStatus: agent.gstStatus,
        paidOut: paidOut(payouts, slug, departure.id),
        settings,
        today: now,
      });
      entries.push({ tripSlug: slug, tripTitle: trip.title, departure, statement });
    }
  }
  entries.sort((a, b) => String(b.departure.start).localeCompare(String(a.departure.start)));

  const sum = (pick) => entries.reduce((s, e) => s + pick(e.statement), 0);
  return {
    agent,
    entries,
    payouts,
    settings,
    totals: {
      collected: sum((s) => s.collected),
      payout: sum((s) => s.payout),
      paid: sum((s) => s.tranches.reduce((t, x) => t + x.paid, 0)),
      dueNow: sum((s) => s.tranches.filter((t) => t.due).reduce((t, x) => t + x.owed, 0)),
      upcoming: sum((s) => s.tranches.filter((t) => !t.due).reduce((t, x) => t + x.owed, 0)),
      owedByAgent: sum((s) => s.owedByAgent),
    },
  };
}

/**
 * Every agent's ledger, for the staff money screen. Suspended and removed
 * agents stay on it: money earned before is still owed.
 */
export async function ledgerBoard({ now = today() } = {}) {
  const db = requireDb();
  const rows = await db.select({ id: agents.id }).from(agents).where(ne(agents.status, "applied"));
  const ledgers = (await Promise.all(rows.map((r) => agentLedger(r.id, { now }))))
    .filter(Boolean)
    .filter((l) => l.entries.some((e) => e.statement.rows.length > 0) || l.payouts.length > 0);
  // Agents with money due first, then by what is coming.
  return ledgers.sort((a, b) => b.totals.dueNow - a.totals.dueNow || b.totals.upcoming - a.totals.upcoming);
}

/**
 * Record a transfer already made in the bank. Refuses more than is owed on
 * that part, so a slip of a zero shows up here and not in the agent's account.
 */
export async function recordPayout(input, { by }) {
  const tranche = input.tranche === "after" ? "after" : input.tranche === "before" ? "before" : null;
  if (!tranche) throw new PartnerError("Say which part this pays: paid in full or booking amounts.");
  const amount = paise(input.amount);
  if (!Number.isInteger(amount) || amount === 0) throw new PartnerError("Enter the amount sent.");
  const reference = String(input.reference ?? "").trim().slice(0, 80);
  if (reference.length < 4) throw new PartnerError("Add the bank reference (UTR) so the agent can match it.");
  const paidOn = String(input.paidOn ?? "");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(paidOn) || paidOn > today()) throw new PartnerError("Give the date the money left, not a future one.");
  const note = String(input.note ?? "").trim().slice(0, 300) || null;
  if (amount < 0 && !note) throw new PartnerError("Say why this payout is being reversed.");

  const ledger = await agentLedger(input.agentId);
  if (!ledger) throw new PartnerError("No such agent.", 404);
  const entry = ledger.entries.find((e) => e.tripSlug === input.tripSlug && e.departure.id === input.departureId);
  if (!entry) throw new PartnerError("That departure isn't this agent's.", 404);
  if (entry.statement.missing.length) throw new PartnerError("Payouts for this agent wait on a missing setting. See the note on the departure.");
  const part = entry.statement.tranches.find((t) => t.kind === tranche);
  if (amount > part.owed) {
    throw new PartnerError(`Only ${inr(part.owed)} is owed on this part.`);
  }
  if (amount < 0 && -amount > part.paid) throw new PartnerError("That reverses more than was paid on this part.");

  const db = requireDb();
  const saved = await db.transaction(async (tx) => {
    const [row] = await tx
      .insert(agentPayouts)
      .values({
        agentId: input.agentId,
        tripSlug: input.tripSlug,
        departureId: input.departureId,
        tranche,
        amountPaise: BigInt(amount),
        reference,
        paidOn,
        note,
        recordedByName: by,
      })
      .returning();
    await logActivity(tx, input.agentId, amount > 0 ? "payout.recorded" : "payout.reversed", {
      actorName: by,
      tripSlug: input.tripSlug,
      note: `${inr(amount)} · ${reference}`,
    });
    // This payout settles the part: what YaadiGo kept on it is now earned.
    if (amount > 0 && amount === part.owed) {
      await recogniseFees(tx, { agentId: input.agentId, tripSlug: input.tripSlug, departureId: input.departureId, tranche, statement: entry.statement, by });
    }
    return { ...row, amountPaise: Number(row.amountPaise) };
  });

  if (amount > 0) {
    const what = tranche === "before" ? "full payments" : "booking amounts";
    await emit(
      "payout.recorded",
      {
        agentId: input.agentId,
        summary: `${inr(amount)} to ${ledger.agent.businessName} for ${entry.tripTitle}`,
        agentMessage: `YaadiGo sent you ${inr(amount)} for ${entry.tripTitle}, ${shortDate(entry.departure.start)} (${what}). Bank reference ${reference}, sent ${shortDate(paidOn)}.`,
        href: "/admin/partners/money",
      },
      { amount: amount / 100, actorName: by },
    ).catch((error) => console.error("[ledger] payout not announced", error));
  }
  return saved;
}

/** One agent's payouts for one departure, newest first. */
export async function departurePayouts(agentId, tripSlug, departureId) {
  const db = requireDb();
  const rows = await db
    .select()
    .from(agentPayouts)
    .where(and(eq(agentPayouts.agentId, agentId), eq(agentPayouts.tripSlug, tripSlug), eq(agentPayouts.departureId, departureId)))
    .orderBy(desc(agentPayouts.paidOn));
  return rows.map((r) => ({ ...r, amountPaise: Number(r.amountPaise) }));
}

/**
 * Move YaadiGo's commission, the GST on it and any TCS out of travellers'
 * held money into what YaadiGo earned and owes the government. Posts only
 * the change since last time, so a later booking or cancellation on a part
 * that was settled before still ends up right.
 */
async function recogniseFees(tx, { agentId, tripSlug, departureId, tranche, statement, by }) {
  const prefix = `fee:${agentId}:${tripSlug}:${departureId}:${tranche}`;
  const done = await tx
    .select({ account: ledgerEntries.account, paise: ledgerEntries.amountPaise, key: ledgerEntries.postingKey })
    .from(ledgerEntries)
    .where(and(eq(ledgerEntries.agentId, agentId), eq(ledgerEntries.departureId, departureId), eq(ledgerEntries.kind, "fee")));
  const mine = done.filter((r) => r.key.startsWith(`${prefix}:`));
  const booked = {};
  for (const r of mine) booked[r.account] = (booked[r.account] ?? 0) - Number(r.paise);
  const lines = feeRecognitionLines(trancheFees(statement, tranche), booked);
  if (lines.length === 0) return null;
  const n = new Set(mine.map((r) => r.key)).size + 1;
  return postJournal(
    {
      key: `${prefix}:${n}`,
      kind: "fee",
      by,
      memo: tranche === "before" ? "Fees on full payments" : "Fees on booking amounts",
      lines: lines.map((l) => ({ ...l, agentId, tripSlug, departureId })),
    },
    { tx },
  );
}
