import AlertsOff from "@/components/cms/alerts-off";
import Link from "next/link";
import { currentUser } from "@/lib/cms/auth";
import { loadDesk } from "@/lib/admin/desk-data";
import { attentionItems, upcomingDepartures } from "@/lib/admin/attention";
import { rankLeads, followUpDraft } from "@/lib/admin/lead-score";
import { buildBriefing } from "@/lib/admin/briefing";
import { SUGGESTIONS } from "@/lib/admin/ask";
import AskBox from "@/components/cms/ask-box";
import WorkToday from "@/components/cms/work-today";
import { buildMyDay } from "@/lib/crm/workspace";
import { userCan } from "@/lib/crm/schema";
import CheckInCard from "@/components/cms/check-in-card";
import { ChevronIcon, CheckIcon } from "@/components/icons";

export const metadata = { title: "Overview" };
export const dynamic = "force-dynamic";

/**
 * The admin home: a desk that works for you, not a list of counts.
 *
 *   1. A briefing in plain sentences, and a box to ask the data anything.
 *   2. Four numbers that change what you do today.
 *   3. "Do these next": jobs and early warnings, worst first, one button each.
 *   4. Leads ranked by how ready they are, each with its next step as a
 *      one-click action: call, a drafted WhatsApp to approve and send, or a
 *      quote drafted from the enquiry.
 *   5. The next 14 days of departures and how full each is.
 *
 * Everything is worked out from live records on each request; nothing on
 * this page is a guess or a model's invention.
 */

// The moment the page was rendered; one clock for every rule on it.
const renderedAt = () => Date.now();

const TONE = {
  danger: { dot: "bg-flare" },
  warn: { dot: "bg-lime" },
  info: { dot: "bg-accent" },
  good: { dot: "bg-good" },
  muted: { dot: "bg-paper-text-faint/50" },
};

const TIER_DOT = {
  hot: "bg-flare",
  warm: "bg-lime",
  cool: "bg-paper-text-faint/40",
};

const IST = "Asia/Kolkata";
const rupees = (paise) => `₹${Math.round((paise ?? 0) / 100).toLocaleString("en-IN")}`;

function dayLabel(start) {
  const date = new Date(`${String(start).slice(0, 10)}T00:00:00+05:30`);
  return date.toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short", timeZone: IST });
}

function greeting(now) {
  const hour = Number(new Date(now).toLocaleString("en-GB", { hour: "numeric", hour12: false, timeZone: IST }));
  return hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";
}

/** wa.me wants the number with its country code and nothing else. */
function whatsappHref(phone, text) {
  const digits = String(phone ?? "").replace(/\D/g, "");
  if (digits.length < 10) return null;
  const number = digits.length === 10 ? `91${digits}` : digits;
  return `https://wa.me/${number}?text=${encodeURIComponent(text)}`;
}

function stepAction(row) {
  const { lead, next } = row;
  if (next.kind === "call" && lead.phone) return { href: `tel:${String(lead.phone).replace(/[^\d+]/g, "")}`, label: next.label };
  if (next.kind === "whatsapp") {
    const href = whatsappHref(lead.phone, followUpDraft(lead));
    if (href) return { href, label: next.label, external: true };
  }
  if (next.kind === "quote") return { href: `/admin/quotations/new?lead=${lead.id}`, label: next.label };
  return { href: `/admin/leads/${lead.id}`, label: next.label === "Call now" ? "Open" : next.label };
}

export default async function AdminOverview() {
  const user = await currentUser();
  const desk = await loadDesk(user);
  const { can, seesTrips, leads, bookings } = desk;

  const seesTeam = userCan(user, "team.read");
  const day = can.leads ? await buildMyDay({ ownerId: seesTeam ? null : user.id }) : null;

  const now = renderedAt();
  const { items } = attentionItems(desk, { now });
  const departures = upcomingDepartures(desk.trips, { now, days: 14 });
  const ranked = can.leads ? rankLeads(leads, { now }) : [];
  const briefing = buildBriefing({ items, ranked, departures });

  const today = new Date(now).toLocaleDateString("en-CA", { timeZone: IST });
  const istDay = (value) => (value ? new Date(value).toLocaleDateString("en-CA", { timeZone: IST }) : null);
  const owed = bookings.filter((b) => b.status === "confirmed").reduce((sum, b) => sum + (b.advance ?? 0), 0);
  const seatsTaken = departures.reduce((sum, d) => sum + d.taken, 0);
  const seatsTotal = departures.reduce((sum, d) => sum + d.capacity, 0);

  const kpis = [
    can.leads && { label: "Enquiries today", value: leads.filter((l) => istDay(l.receivedAt ?? l.createdAt) === today).length, href: "/admin/leads" },
    can.leads && { label: "Hot leads", value: ranked.filter((r) => r.tier === "hot").length, href: "/admin/leads" },
    can.bookings && { label: "Advance owed", value: rupees(owed), href: "/admin/bookings" },
    seesTrips && { label: "Seats taken, 14 days", value: seatsTotal ? `${seatsTaken}/${seatsTotal}` : "None", href: "/admin/departures" },
  ].filter(Boolean);

  const firstName = String(user?.name ?? "").split(" ")[0];

  const [topItems, moreItems] = [items.slice(0, 3), items.slice(3)];
  const [topLeads, moreLeads] = [ranked.slice(0, 4), ranked.slice(4, 10)];
  const [topDeps, moreDeps] = [departures.slice(0, 5), departures.slice(5, 12)];

  return (
    <div className="mx-auto flex max-w-[1180px] flex-col gap-8 lg:gap-10">
      <AlertsOff />
      {/* The day's work first, bright until it is opened that day */}
      {day && (
        <WorkToday
          today={today}
          team={seesTeam}
          counts={[
            { label: "Overdue calls", value: day.counts.overdue, href: "/admin/leads?due=overdue" },
            { label: "Calls due today", value: day.counts.today, href: "/admin/leads?due=today" },
            { label: "Not called yet", value: day.counts.untouched, href: "/admin/leads?stage=new" },
            { label: "Quotes to chase", value: day.counts.chase, href: "/admin/quotations" },
          ]}
        />
      )}

      {/* 0. Check in and out for the day: office or work from home */}
      <CheckInCard />

      {/* 1. Briefing and ask: plain text on the page, no box around it */}
      <section className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,440px)] lg:items-start lg:gap-12">
        <div>
          <p className="text-[12px] font-medium text-paper-text-faint">
            {new Date(now).toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "long", timeZone: IST })}
          </p>
          <h1 className="mt-1 font-display text-[22px] font-bold leading-tight text-paper-text lg:text-[26px]">
            {firstName ? `${greeting(now)}, ${firstName}` : "Today"}
          </h1>
          <ul className="mt-2.5 flex flex-col gap-1">
            {briefing.map((line) => (
              <li key={line} className="flex gap-2 text-[13.5px] leading-relaxed text-paper-text-muted">
                <span className="mt-[9px] h-1 w-1 shrink-0 rounded-full bg-accent" aria-hidden="true" />
                {line}
              </li>
            ))}
          </ul>
        </div>
        <AskBox suggestions={SUGGESTIONS.slice(0, 3)} />
      </section>

      {/* 2. Four numbers in one quiet strip */}
      {kpis.length > 0 && (
        <dl className="grid grid-cols-2 gap-y-4 border-y border-paper-line py-4 lg:grid-cols-4 lg:divide-x lg:divide-paper-line">
          {kpis.map((kpi) => (
            <Link key={kpi.label} href={kpi.href} className="group lg:px-6 lg:first:pl-0">
              <dt className="text-[12px] text-paper-text-faint">{kpi.label}</dt>
              <dd className="mt-0.5 font-display text-[22px] font-semibold leading-tight text-paper-text group-hover:text-accent">{kpi.value}</dd>
            </Link>
          ))}
        </dl>
      )}

      <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_320px] lg:gap-12">
        <div className="flex min-w-0 flex-col gap-8">
          {/* 3. Jobs and early warnings: the top three, the rest one tap away */}
          <section aria-labelledby="do-next">
            <SectionHead id="do-next" title="Do these next" />
            {items.length === 0 ? (
              <p className="flex items-center gap-2 py-2 text-[13.5px] text-paper-text-muted">
                <CheckIcon size={14} className="text-good" /> All clear for now.
              </p>
            ) : (
              <>
                <ul className="divide-y divide-paper-line">
                  {topItems.map((item) => <JobRow key={item.key} item={item} />)}
                </ul>
                {moreItems.length > 0 && (
                  <More label={`${moreItems.length} more`}>
                    <ul className="divide-y divide-paper-line">
                      {moreItems.map((item) => <JobRow key={item.key} item={item} />)}
                    </ul>
                  </More>
                )}
              </>
            )}
          </section>

          {/* 4. Leads, ranked, next step one click away */}
          {can.leads && (
            <section aria-labelledby="leads-first">
              <SectionHead id="leads-first" title="Leads to work first" href="/admin/leads" link="All leads" />
              {ranked.length === 0 ? (
                <p className="py-2 text-[13.5px] text-paper-text-muted">No open leads. New enquiries land here, ranked.</p>
              ) : (
                <>
                  <ul className="divide-y divide-paper-line">
                    {topLeads.map((row, index) => <LeadRow key={row.lead.id} row={row} first={index === 0} />)}
                  </ul>
                  {moreLeads.length > 0 && (
                    <More label={`${moreLeads.length} more`}>
                      <ul className="divide-y divide-paper-line">
                        {moreLeads.map((row) => <LeadRow key={row.lead.id} row={row} />)}
                      </ul>
                    </More>
                  )}
                </>
              )}
            </section>
          )}
        </div>

        {/* 5. The next two weeks */}
        {seesTrips && (
          <aside aria-labelledby="next-14" className="min-w-0">
            <SectionHead id="next-14" title="Next 14 days" href="/admin/departures" link="All" />
            {departures.length === 0 ? (
              <p className="py-2 text-[13.5px] text-paper-text-muted">No departures in the next two weeks.</p>
            ) : (
              <>
                <ul className="divide-y divide-paper-line">
                  {topDeps.map((d) => <DepartureRow key={d.id} d={d} />)}
                </ul>
                {moreDeps.length > 0 && (
                  <More label={`${moreDeps.length} more`}>
                    <ul className="divide-y divide-paper-line">
                      {moreDeps.map((d) => <DepartureRow key={d.id} d={d} />)}
                    </ul>
                  </More>
                )}
              </>
            )}
          </aside>
        )}
      </div>
    </div>
  );
}

function SectionHead({ id, title, href, link }) {
  return (
    <div className="mb-1 flex items-baseline justify-between">
      <h2 id={id} className="text-[13px] font-semibold text-paper-text">{title}</h2>
      {href && (
        <Link href={href} className="text-[12px] font-medium text-paper-text-faint hover:text-accent">{link}</Link>
      )}
    </div>
  );
}

/** Secondary rows, folded until asked for. */
function More({ label, children }) {
  return (
    <details className="group border-t border-paper-line">
      <summary className="flex cursor-pointer list-none items-center gap-1 py-2.5 text-[12px] font-medium text-paper-text-faint hover:text-accent [&::-webkit-details-marker]:hidden">
        <span className="group-open:hidden">Show {label}</span>
        <span className="hidden group-open:inline">Show less</span>
        <ChevronIcon size={11} dir="down" className="transition-transform group-open:rotate-180" />
      </summary>
      {children}
    </details>
  );
}

function JobRow({ item }) {
  const tone = TONE[item.tone] ?? TONE.muted;
  return (
    <li>
      <Link href={item.href} className="group flex items-center gap-3 py-3">
        <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${tone.dot}`} aria-hidden="true" />
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[13.5px] font-medium text-paper-text">
            <span className="tabular-nums">{item.count}</span> {item.title}
          </span>
          {item.hint && <span className="block truncate text-[12px] text-paper-text-faint">{item.hint}</span>}
        </span>
        <span className="shrink-0 text-[12px] font-semibold text-accent opacity-80 group-hover:opacity-100">
          {item.action} <span aria-hidden="true">→</span>
        </span>
      </Link>
    </li>
  );
}

function LeadRow({ row, first = false }) {
  const action = stepAction(row);
  const lead = row.lead;
  return (
    <li className="flex items-center gap-3 py-3">
      <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${TIER_DOT[row.tier]}`} title={row.tierLabel} aria-label={row.tierLabel} />
      <Link href={`/admin/leads/${lead.id}`} className="min-w-0 flex-1">
        <span className="block truncate text-[13.5px] font-medium text-paper-text hover:text-accent">
          {lead.name}
          {lead.destination && <span className="font-normal text-paper-text-faint"> · {lead.destination}</span>}
        </span>
        <span className="block truncate text-[12px] text-paper-text-faint">
          {row.tierLabel} · {[row.next.why, ...row.reasons.filter((r) => r !== row.next.why)].filter(Boolean).slice(0, 2).join(" · ")}
        </span>
      </Link>
      <a
        href={action.href}
        {...(action.external ? { target: "_blank", rel: "noopener noreferrer" } : {})}
        className={`inline-flex h-8 shrink-0 items-center rounded-full px-3.5 text-[12px] font-semibold transition-colors ${
          first ? "bg-lime text-accent-deep hover:brightness-95" : "border border-paper-line text-accent hover:border-accent hover:bg-accent-soft"
        }`}
      >
        {action.label}
      </a>
    </li>
  );
}

function DepartureRow({ d }) {
  return (
    <li>
      <Link href={`/admin/departures/${d.tripSlug}/${d.departureId}`} className="block py-2.5 hover:text-accent">
        <span className="flex items-baseline justify-between gap-3">
          <span className="truncate text-[13px] font-medium text-paper-text">{d.tripTitle}</span>
          <span className="shrink-0 text-[11.5px] text-paper-text-faint">{dayLabel(d.start)}</span>
        </span>
        <span className="mt-1.5 flex items-center gap-2.5">
          <span className="h-1 flex-1 overflow-hidden rounded-full bg-paper-line">
            <span className={`block h-full rounded-full ${d.atRisk ? "bg-flare" : d.fill >= 0.85 ? "bg-lime" : "bg-accent"}`} style={{ width: `${Math.max(2, Math.round(d.fill * 100))}%` }} />
          </span>
          <span className={`shrink-0 whitespace-nowrap text-[11.5px] ${d.atRisk ? "font-semibold text-flare" : "text-paper-text-faint"}`}>
            {d.capacity ? `${d.taken}/${d.capacity}` : "No seats"}
          </span>
        </span>
      </Link>
    </li>
  );
}
