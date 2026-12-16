import "server-only";

import { listBookings } from "@/lib/cms/bookings";
import { emit, listEvents } from "@/lib/crm/events";
import { ledgerBoard } from "@/lib/marketplace/ledger";
import { inr } from "@/lib/marketplace/ledger-shared";
import { remindersDue, tripReminderSettings } from "@/lib/marketplace/trip-reminders-shared";
import { shortDate } from "@/lib/partners/view";

const TYPES = ["trip.upcoming", "trip.review_ask", "payout.due"];
const todayIst = (now) => new Date(now + 5.5 * 3_600_000).toISOString().slice(0, 10);

/**
 * The marketplace's own automations, run by the cron with the others:
 * - a traveller hears a few days before the trip who runs it and what is
 *   left to pay that agent; the agent hears who is coming;
 * - after the trip, the traveller is asked how it went;
 * - staff hear when a payout to an agent falls due.
 * Each is sent once; what was sent is read back from the event log.
 */
export async function runTripReminders({ now = Date.now(), env = process.env } = {}) {
  const today = todayIst(now);
  const board = await ledgerBoard({ now: today });
  const entries = board.flatMap((l) => l.entries.map((e) => ({ ...e, agent: l.agent })));
  const settings = tripReminderSettings(env);

  const quick = remindersDue({ entries, today, settings });
  if (quick.length === 0) return { checked: entries.length, sent: 0 };

  const past = await listEvents({ types: TYPES });
  const sent = new Set(past.map((e) => (e.type === "payout.due" ? `payout.due:${e.payload?.key}` : `${e.type}:${e.bookingId}`)));
  const due = remindersDue({ entries, today, settings, sent });
  if (due.length === 0) return { checked: entries.length, sent: 0 };

  const contacts = new Map((await listBookings()).map((b) => [b.id, b]));
  let count = 0;
  for (const d of due) {
    const { entry, row } = d;
    const agent = entry.agent;
    const when = shortDate(entry.departure.start);
    try {
      if (d.type === "trip.upcoming") {
        const b = contacts.get(row.id) ?? {};
        await emit(
          "trip.upcoming",
          {
            agentId: agent?.id,
            reference: row.reference,
            customerName: row.name,
            customerPhone: b.phone ?? null,
            customerEmail: b.email ?? null,
            summary: `${entry.tripTitle}, ${when}: ${row.name}, ${row.travellers} travelling`,
            customerMessage: [
              `${entry.tripTitle} starts on ${when}. Booking ${row.reference}.`,
              agent ? `${agent.businessName} runs your trip. Their number: ${agent.phone}.` : null,
              row.direct > 0 ? `The balance of ${inr(row.direct)} is paid to ${agent?.businessName ?? "the trip team"} before you leave.` : null,
            ]
              .filter(Boolean)
              .join(" "),
            agentMessage: `${row.name} (${row.travellers} travelling, ${row.reference}) starts ${entry.tripTitle} on ${when}.${row.direct > 0 ? ` They still pay you ${inr(row.direct)}.` : ""}`,
          },
          { bookingId: row.id },
        );
      } else if (d.type === "trip.review_ask") {
        const b = contacts.get(row.id) ?? {};
        await emit(
          "trip.review_ask",
          {
            reference: row.reference,
            customerPhone: b.phone ?? null,
            customerEmail: b.email ?? null,
            summary: `${entry.tripTitle}, ${when}: asked ${row.name}`,
            customerMessage: `How was ${entry.tripTitle}${agent ? ` with ${agent.businessName}` : ""}? Reply with a rating from 1 to 5 and a line about it. It helps the next group choose.`,
          },
          { bookingId: row.id },
        );
      } else {
        await emit(
          "payout.due",
          {
            key: d.key,
            summary: `${inr(d.tranche.owed)} due to ${agent?.businessName ?? "an agent"} for ${entry.tripTitle}, ${when} (${d.tranche.label})`,
            href: "/admin/partners/money",
          },
          { amount: d.tranche.owed / 100 },
        );
      }
      count += 1;
    } catch (error) {
      console.error(`[trip-reminders] ${d.type} failed`, error);
    }
  }
  return { checked: entries.length, sent: count };
}
