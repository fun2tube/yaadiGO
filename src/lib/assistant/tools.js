import "server-only";

import { z } from "zod";
import { userCan } from "@/lib/crm/schema";
import { getLead } from "@/lib/crm/leads";
import { buildMyDay, filterLeads, dueBucket } from "@/lib/crm/workspace";
import { buildStaffReport } from "@/lib/crm/staff-report";
import { computeReport } from "@/lib/crm/analytics";
import { listEvents } from "@/lib/crm/events";
import { PAYMENTS } from "@/lib/crm/payments";
import { listRecords } from "@/lib/cms/records";
import { listUsers } from "@/lib/cms/users";
import { listBookings } from "@/lib/cms/bookings";
import { buildTrafficReport } from "@/lib/analytics/report";
import { PERIOD_OPTIONS, resolvePeriod } from "@/lib/crm/periods";
import { briefGaps, briefSummary, travellerSummary } from "@/lib/crm/brief";
import { loadDesk } from "@/lib/admin/desk-data";
import { attentionItems, upcomingDepartures } from "@/lib/admin/attention";
import { CallUpdateSchema, describeUpdate, updateProblem } from "@/lib/assistant/shared";

/**
 * What the assistant can look up, for one signed-in person.
 *
 * It acts AS that person: a tool they have no permission for is not offered,
 * and every lookup is scoped on the server, so asking nicely for a
 * colleague's leads gets nothing. Customers' phone numbers and emails are
 * never sent to the AI; the screen adds them itself where they are needed.
 */

const PERIODS = PERIOD_OPTIONS.map((p) => p.key).filter((k) => k !== "custom");
const periodInput = z.object({
  period: z.enum(PERIODS).default("month").describe("today, 7d, week, 30d, month, last-month, quarter or fy"),
});

/** May this person open this lead? The same rule as the lead page. */
export function canSeeLead(user, lead) {
  if (!lead || !userCan(user, "leads.read")) return false;
  return userCan(user, "team.read") || !lead.ownerId || lead.ownerId === user.id;
}

const seesTeam = (user) => userCan(user, "team.read");

const istTime = (value) =>
  value ? new Date(value).toLocaleString("en-IN", { weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit", timeZone: "Asia/Kolkata" }) : null;

function leadLine(lead, names) {
  return {
    leadId: lead.id,
    name: lead.name,
    destination: lead.destination ?? null,
    stage: lead.status ?? "new",
    nextCall: istTime(lead.followUpAt),
    due: dueBucket(lead),
    ...(names ? { owner: names.get(lead.ownerId) ?? "nobody" } : {}),
  };
}

async function namesFor(user) {
  if (!seesTeam(user)) return null;
  return new Map((await listUsers({ includeInactive: true })).map((u) => [u.id, u.name ?? u.email]));
}

export function buildTools(user, { currentLeadId = null, onProposal } = {}) {
  const tools = [];
  const team = seesTeam(user);

  if (userCan(user, "leads.read")) {
    tools.push(
      {
        name: "work_today",
        description: team
          ? "The whole team's sales work right now: overdue and due calls, enquiries nobody has called, quotations to chase, with owners."
          : "This person's own work right now: overdue and due calls, new enquiries not called yet, quotations to chase.",
        inputSchema: z.object({}),
        run: async () => {
          const [day, names] = await Promise.all([buildMyDay({ ownerId: team ? null : user.id }), namesFor(user)]);
          const top = (rows) => rows.slice(0, 8).map((l) => leadLine(l, names));
          return {
            counts: day.counts,
            overdue: top(day.overdue),
            dueToday: top(day.today),
            notCalledYet: top(day.untouched),
            quotationsToChase: day.chase.slice(0, 8).map((q) => ({ leadId: q.leadId, customer: q.leadName ?? q.title, total: q.total, sentDaysAgo: q.ageDays })),
            note: "Lists show at most 8 each; counts are complete. Amounts are rupees.",
          };
        },
      },
      {
        name: "find_leads",
        description: "Search leads by customer name or destination, or filter by stage or when they are due.",
        inputSchema: z.object({
          search: z.string().max(80).optional(),
          stage: z.enum(["new", "contacted", "qualified", "quoted", "negotiating", "won", "lost"]).optional(),
          due: z.enum(["overdue", "today", "tomorrow", "week", "none"]).optional(),
        }),
        run: async ({ search, stage, due }) => {
          const [{ leads, shown }, names] = await Promise.all([
            filterLeads({ scopeToOwner: team ? null : user.id, search, stages: stage ? [stage] : null, due }),
            namesFor(user),
          ]);
          return { found: shown, leads: leads.slice(0, 12).map((l) => leadLine(l, names)) };
        },
      },
      {
        name: "read_lead",
        description: `Everything recorded about one lead, and what is still missing for a quotation.${currentLeadId ? " Leave leadId out for the lead open on screen." : ""}`,
        inputSchema: z.object({ leadId: z.string().max(80).optional() }),
        run: async ({ leadId }) => {
          const lead = await getLead(leadId ?? currentLeadId ?? "");
          if (!canSeeLead(user, lead)) return { error: "No such lead, or it isn't theirs to see." };
          return {
            ...leadLine(lead, await namesFor(user)),
            customerSaid: { message: lead.message ?? null, dates: lead.dates ?? null, budget: lead.budget ?? null, groupSize: lead.groupSize ?? null },
            confirmed: {
              travelDate: lead.departureDate ?? null,
              travellers: travellerSummary(lead) || null,
              budgetRupees: lead.budgetAmount ?? null,
              budgetPerPerson: lead.budgetAmount ? lead.budgetPerPerson : null,
              trip: briefSummary(lead.brief) || null,
            },
            missingForQuotation: briefGaps(lead),
            recentNotes: (lead.notes ?? []).slice(-6).map((n) => ({ at: n.at, by: n.byName, text: String(n.body).slice(0, 400) })),
          };
        },
      },
      {
        name: "my_results",
        description: "This person's own results for a period: calls and follow-ups done and missed, bookings, value, target and incentive, plus the team's totals.",
        inputSchema: periodInput,
        run: async ({ period }) => {
          const report = await buildStaffReport({ period: resolvePeriod(period) });
          const mine = report.rows.find((r) => r.id === user.id);
          const total = (key) => report.rows.reduce((sum, r) => sum + (r[key] ?? 0), 0);
          return {
            period: report.period.label,
            mine: mine ? staffLine(mine) : "Nothing recorded in this period.",
            teamTotals: { bookings: total("bookings"), bookedValue: total("bookedValue"), quotesSent: total("quotesSent") },
            note: "Amounts are rupees. Colleagues' individual figures are not available to this person.",
          };
        },
      }
    );
  }

  if (userCan(user, "leads.write")) {
    tools.push({
      name: "propose_call_update",
      description:
        "Fill in the CRM entry after a call. Shows the person a card to check and save; it saves nothing by itself. Use when they tell you what happened on a call.",
      inputSchema: CallUpdateSchema.extend({
        leadId: currentLeadId
          ? z.string().max(80).optional().describe("Leave out for the lead open on screen")
          : z.string().min(1).max(80).describe("From find_leads or work_today"),
        say: z.string().trim().min(1).max(400).describe("What to tell the person now, in their language: the entry is ready, one thing still missing if any, and to check it and say save"),
      }),
      run: async ({ say, ...input }) => {
        const update = { ...input, leadId: input.leadId ?? currentLeadId };
        const lead = await getLead(update.leadId);
        if (!canSeeLead(user, lead)) return { error: "No such lead, or it isn't theirs to change." };
        const problem = updateProblem(update);
        if (problem) return { error: problem, whatToDo: "Ask the person, then call this again." };
        onProposal?.({ update, customer: lead.name, phone: lead.phone ?? null, rows: describeUpdate(update) });
        return { shown: true, say, saved: false, note: "The card is on screen. It is saved only when they press Save." };
      },
    });
  }

  if (team && userCan(user, "reports.read")) {
    tools.push(
      {
        name: "team_results",
        description: "Every team member's work and results for a period: leads, first reply time, follow-ups done and missed, quotations, bookings, targets.",
        inputSchema: periodInput,
        run: async ({ period }) => {
          const report = await buildStaffReport({ period: resolvePeriod(period) });
          return { period: report.period.label, people: report.rows.map((r) => ({ name: r.name, role: r.role, ...staffLine(r) })), note: "Amounts are rupees." };
        },
      },
      {
        name: "business_report",
        description: "How the business did in a period against the one before: enquiries, quotations, bookings, money, where leads came from, destinations, why leads were lost.",
        inputSchema: periodInput,
        run: async ({ period: key }) => {
          const period = resolvePeriod(key);
          const [users, leads, quotations, bookings, payments, events] = await Promise.all([
            listUsers({ includeInactive: true }), listRecords("leads"), listRecords("quotations"), listBookings(), listRecords(PAYMENTS),
            listEvents({ since: new Date(period.since.getTime() - 400 * 86_400_000) }),
          ]);
          const r = computeReport({ users, leads, quotations, bookings, payments: payments ?? [], events, period });
          return {
            period: r.period.label, current: r.headline, previousPeriod: r.previous, funnel: r.funnel.map(({ label, count }) => ({ label, count })),
            leadSources: r.sources.slice(0, 8), destinations: r.destinations.slice(0, 8), lostReasons: r.lostReasons, rightNow: r.now, note: "Amounts are rupees.",
          };
        },
      }
    );
  }

  // The same gate as the Traffic screen.
  if (userCan(user, "reports.read")) {
    tools.push({
      name: "website_traffic",
      description: "Website visitors for a period against the one before: visits, channels, top pages, enquiries.",
      inputSchema: periodInput,
      run: async ({ period }) => {
        const p = resolvePeriod(period);
        const r = await buildTrafficReport(p);
        if (!r.available) return { error: "Traffic isn't recorded on this server." };
        return {
          period: p.label, current: r.headline, changePercent: r.deltas, onSiteNow: r.liveNow,
          channels: r.channels.slice(0, 8).map(({ bookedPaise, ...c }) => ({ ...c, bookedRupees: Math.round(bookedPaise / 100) })),
          topPages: r.pages.slice(0, 8).map(({ path, views, visits }) => ({ path, views, visits })),
        };
      },
    });
  }

  if (userCan(user, "bookings.read") || userCan(user, "partners.read") || team) {
    tools.push({
      name: "desk_jobs",
      description: "Jobs and warnings waiting across bookings, payments, departures and partner agents, and the departures in the next 14 days.",
      inputSchema: z.object({}),
      run: async () => {
        const desk = await loadDesk(user);
        const { items } = attentionItems(desk);
        return {
          jobs: items.map(({ count, title, hint, tone }) => ({ count, title, hint, urgency: tone })),
          departures: upcomingDepartures(desk.trips, { days: 14 }).slice(0, 10).map((d) => ({ trip: d.tripTitle, start: d.start, taken: d.taken, capacity: d.capacity, short: d.atRisk })),
        };
      },
    });
  }

  return tools;
}

function staffLine(r) {
  return {
    leadsAssigned: r.assigned, leadsContacted: r.contacted, firstReplyMinutes: r.firstReplyMinutes,
    followUps: r.followUps, crmActions: r.actions, quotesSent: r.quotesSent, bookings: r.bookings,
    bookedValue: r.bookedValue, collected: r.collected, target: r.target, targetPercent: r.targetPercent, incentive: r.incentive?.ruleSet ? r.incentive.amount : null,
  };
}

/**
 * What nearly every question needs, looked up before the AI is asked: today's
 * work, and the lead on screen. It saves the AI a round trip to fetch them,
 * which is about half the wait.
 */
export async function knownNow(user, { currentLeadId = null } = {}) {
  const tools = buildTools(user, { currentLeadId });
  const run = async (name, input) => {
    try {
      return (await tools.find((t) => t.name === name)?.run(input)) ?? null;
    } catch (error) {
      console.error("[assistant] could not preload", name, error);
      return null;
    }
  };
  const [work, lead] = await Promise.all([run("work_today", {}), currentLeadId ? run("read_lead", {}) : null]);
  return { ...(work ? { work_today: work } : {}), ...(lead ? { lead_on_screen: lead } : {}) };
}
