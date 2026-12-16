/**
 * "Ask anything": plain questions answered from the desk's own data.
 *
 * Each question type is a rule that reads the same records the screens read,
 * so the answer is exact, instant and costs nothing. English and everyday
 * Hinglish both match ("kisne pay nahi kiya", "seats kitni bachi"). A question
 * no rule understands gets an honest "not yet" and the questions that work,
 * never a guess.
 *
 * Pure: the route loads the data (scoped to what this person may see) and
 * passes it in.
 */

import { rankLeads } from "@/lib/admin/lead-score";
import { matchScore } from "@/lib/admin/search-shared";

const DAY = 86400000;
const rupees = (paise) => `₹${Math.round((paise ?? 0) / 100).toLocaleString("en-IN")}`;
const has = (q, ...words) => words.some((w) => q.includes(w));
const istDay = (v) => (v ? new Date(v).toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" }) : null);

export const SUGGESTIONS = [
  "Who hasn't paid yet?",
  "Which leads should I call first?",
  "Which departures are short?",
  "Seats left this weekend",
  "Trips without an agent",
];

function departuresOf(trips, now, days = 60) {
  return (trips ?? []).flatMap((trip) =>
    (trip.departures ?? [])
      .map((d) => ({ trip, d, start: new Date(`${String(d.start).slice(0, 10)}T00:00:00+05:30`).getTime() }))
      .filter(({ start, d }) => start + DAY > now && start < now + days * DAY && !["cancelled", "completed"].includes(d.status))
  ).sort((a, b) => a.start - b.start);
}

const RULES = [
  {
    key: "unpaid",
    test: (q) => has(q, "paid", "payment", "advance", "owe", "pending amount", "baki", "pay nahi", "dues"),
    run: ({ bookings }) => {
      const rows = (bookings ?? []).filter((b) => b.status === "confirmed");
      const total = rows.reduce((s, b) => s + (b.advance ?? 0), 0);
      return {
        answer: rows.length
          ? `${rows.length} confirmed booking${rows.length === 1 ? " hasn't" : "s haven't"} paid the advance yet, ${rupees(total)} in all.`
          : "Everyone with a confirmed booking has paid their advance.",
        rows: rows.slice(0, 8).map((b) => ({
          title: b.name ?? "Customer",
          detail: [b.tripTitle, rupees(b.advance)].filter(Boolean).join(" · "),
          href: `/admin/bookings/${b.id}`,
        })),
      };
    },
  },
  {
    key: "call-first",
    test: (q) => has(q, "call first", "hot", "best lead", "priority", "who to call", "whom to call", "kisko call", "which leads", "top leads"),
    run: ({ leads, now }) => {
      const ranked = rankLeads(leads, { now }).slice(0, 5);
      return {
        answer: ranked.length
          ? `Start with ${ranked[0].lead.name}. ${ranked[0].next.why ?? ""}`.trim()
          : "No open leads right now.",
        rows: ranked.map((r) => ({ title: r.lead.name, detail: `${r.tierLabel} · ${r.next.label}${r.reasons[0] ? ` · ${r.reasons[0]}` : ""}`, href: `/admin/leads/${r.lead.id}` })),
      };
    },
  },
  {
    key: "new-leads",
    test: (q) => has(q, "lead", "enquir", "inquir"),
    run: ({ leads, now }) => {
      const today = istDay(now);
      const fresh = (leads ?? []).filter((l) => istDay(l.receivedAt ?? l.createdAt) === today);
      const waiting = (leads ?? []).filter((l) => (l.status ?? "new") === "new");
      return {
        answer: `${fresh.length} enquir${fresh.length === 1 ? "y" : "ies"} today, ${waiting.length} still not called.`,
        rows: waiting.slice(0, 8).map((l) => ({ title: l.name, detail: [l.destination, l.phone].filter(Boolean).join(" · "), href: `/admin/leads/${l.id}` })),
      };
    },
  },
  {
    key: "short",
    test: (q) => has(q, "short", "risk", "not run", "minimum", "slow", "cancel"),
    run: ({ trips, now }) => {
      const rows = departuresOf(trips, now).filter(({ d }) => d.atRisk);
      return {
        answer: rows.length
          ? `${rows.length} departure${rows.length === 1 ? " is" : "s are"} short of the group size needed to run.`
          : "Every upcoming departure has its minimum group, or has none set.",
        rows: rows.slice(0, 8).map(({ trip, d }) => ({ title: trip.title, detail: `${String(d.start).slice(0, 10)} · ${d.booked ?? 0} of ${d.minToRun} needed`, href: `/admin/departures/${trip.slug}/${d.id}` })),
      };
    },
  },
  {
    key: "no-agent",
    test: (q) => has(q, "without agent", "no agent", "unassigned", "without an agent", "agent nahi"),
    run: ({ board }) => {
      const rows = (board ?? []).filter((t) => t.status === "published" && !t.main);
      return {
        answer: rows.length ? `${rows.length} live trip${rows.length === 1 ? " has" : "s have"} no agent.` : "Every live trip has an agent.",
        rows: rows.slice(0, 8).map((t) => ({ title: t.title, detail: "Assign a main agent", href: "/admin/partners/assign" })),
      };
    },
  },
  {
    key: "papers",
    test: (q) => has(q, "agent", "partner", "papers", "kyc", "documents"),
    run: ({ agents }) => {
      const rows = (agents ?? []).filter((a) => (a.kyc?.waiting ?? 0) > 0 || a.status === "applied");
      return {
        answer: rows.length ? `${rows.length} agent${rows.length === 1 ? " is" : "s are"} waiting on a papers check.` : "No agent papers are waiting.",
        rows: rows.slice(0, 8).map((a) => ({ title: a.businessName ?? a.contactName, detail: a.contactName, href: `/admin/partners/${a.id}` })),
      };
    },
  },
  {
    key: "seats",
    test: (q) => has(q, "seat", "full", "departure", "batch", "weekend", "bachi", "khali"),
    run: ({ trips, now, question }) => {
      let rows = departuresOf(trips, now, has(question, "weekend") ? 8 : 30);
      if (has(question, "weekend")) {
        rows = rows.filter(({ start }) => [0, 5, 6].includes(new Date(start + 5.5 * 3600000).getUTCDay()));
      }
      // A trip named in the question narrows it to that trip.
      const named = rows.filter(({ trip }) => matchScore(question, [trip.title]) >= 40);
      if (named.length) rows = named;
      const left = rows.reduce((s, { d }) => s + (d.seatsLeft ?? 0), 0);
      return {
        answer: rows.length ? `${left} seat${left === 1 ? "" : "s"} left across ${rows.length} departure${rows.length === 1 ? "" : "s"}.` : "No departures in that window.",
        rows: rows.slice(0, 8).map(({ trip, d }) => ({ title: trip.title, detail: `${String(d.start).slice(0, 10)} · ${d.seatsLeft} left of ${d.capacity}`, href: `/admin/departures/${trip.slug}/${d.id}` })),
      };
    },
  },
];

export function answerQuestion(question, data, { now = Date.now() } = {}) {
  const q = String(question ?? "").toLowerCase().replace(/[’']/g, "").trim();
  if (q.length < 3) return { understood: false, answer: "Ask about payments, leads, seats, departures or agents.", rows: [], suggestions: SUGGESTIONS };
  const rule = RULES.find((r) => r.test(q));
  if (!rule) {
    return {
      understood: false,
      answer: "I can't answer that one yet. These work today:",
      rows: [],
      suggestions: SUGGESTIONS,
    };
  }
  return { understood: true, topic: rule.key, ...rule.run({ ...data, now, question: q }) };
}
