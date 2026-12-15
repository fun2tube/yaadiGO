import Link from "next/link";
import { currentUser } from "@/lib/cms/auth";
import { loadDesk } from "@/lib/admin/desk-data";
import { attentionItems, upcomingDepartures } from "@/lib/admin/attention";
import { rankLeads, followUpDraft } from "@/lib/admin/lead-score";
import { buildBriefing } from "@/lib/admin/briefing";
import { SUGGESTIONS } from "@/lib/admin/ask";
import AskBox from "@/components/cms/ask-box";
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
  danger: { dot: "bg-flare", ring: "border-flare/30" },
  warn: { dot: "bg-sun", ring: "border-sun/30" },
  info: { dot: "bg-accent", ring: "border-paper-line" },
  good: { dot: "bg-good", ring: "border-paper-line" },
  muted: { dot: "bg-paper-text-faint", ring: "border-paper-line" },
};

const TIER = {
  hot: "bg-flare-soft text-flare",
  warm: "bg-sun-soft text-warn",
  cool: "bg-paper-dim text-paper-text-muted",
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

  const now = renderedAt();
  const { items, clear } = attentionItems(desk, { now });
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

  return (
    <div className="flex flex-col gap-6 lg:gap-7">
      {/* 1. Briefing and ask */}
      <section className="relative overflow-hidden rounded-3xl border border-accent/15 bg-gradient-to-br from-accent-soft via-card to-sun-soft/60 p-5 lg:p-7">
        <div className="grid gap-5 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)] lg:gap-8">
          <div>
            <p className="font-mono text-[11px] uppercase tracking-[0.12em] text-accent-deep/70">
              {new Date(now).toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "long", timeZone: IST })}
            </p>
            <h1 className="mt-1.5 font-display text-[26px] font-bold leading-tight tracking-tight text-accent-deep lg:text-[32px]">
              {firstName ? `${greeting(now)}, ${firstName}` : "Today"}
            </h1>
            <ul className="mt-3 flex flex-col gap-1.5">
              {briefing.map((line) => (
                <li key={line} className="flex gap-2.5 text-[14.5px] leading-snug text-paper-text">
                  <span className="mt-[7px] h-1.5 w-1.5 shrink-0 rounded-full bg-lime" aria-hidden="true" />
                  {line}
                </li>
              ))}
            </ul>
          </div>
          <div className="lg:pt-6">
            <AskBox suggestions={SUGGESTIONS} />
          </div>
        </div>
      </section>

      {/* 2. Numbers that change today */}
      {kpis.length > 0 && (
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {kpis.map((kpi) => (
            <Link key={kpi.label} href={kpi.href} className="rounded-2xl border border-paper-line bg-card px-4 py-3.5 transition-colors hover:border-accent/40">
              <span className="block text-[12px] font-semibold text-paper-text-muted">{kpi.label}</span>
              <span className="mt-1 block font-display text-[24px] font-bold leading-tight text-accent-deep lg:text-[28px]">{kpi.value}</span>
            </Link>
          ))}
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_380px] lg:gap-7">
        <div className="flex min-w-0 flex-col gap-7">
          {/* 3. Jobs and early warnings */}
          <section aria-labelledby="do-next">
            <h2 id="do-next" className="mb-3 font-display text-[17px] font-bold text-paper-text">Do these next</h2>
            {items.length === 0 ? (
              <div className="flex items-center gap-3 rounded-2xl border border-paper-line bg-card px-5 py-5">
                <span className="flex h-9 w-9 items-center justify-center rounded-full bg-lime-soft text-lime-ink"><CheckIcon size={16} /></span>
                <p className="text-[14px] text-paper-text">All clear. New requests and warnings show up here.</p>
              </div>
            ) : (
              <ul className="flex flex-col gap-2">
                {items.map((item) => {
                  const tone = TONE[item.tone] ?? TONE.muted;
                  return (
                    <li key={item.key} className={`flex items-center gap-3 rounded-2xl border bg-card px-4 py-3 lg:px-5 ${tone.ring}`}>
                      <span className={`h-2 w-2 shrink-0 rounded-full ${tone.dot}`} aria-hidden="true" />
                      <span className="w-8 shrink-0 font-display text-[22px] font-bold leading-none text-paper-text">{item.count}</span>
                      <span className="min-w-0 flex-1">
                        <span className="block text-[14px] font-semibold leading-snug text-paper-text">{item.title}</span>
                        {item.hint && <span className="block truncate text-[12.5px] text-paper-text-muted">{item.hint}</span>}
                      </span>
                      <Link href={item.href} aria-label={item.action} className="inline-flex h-9 shrink-0 items-center gap-1 rounded-xl bg-accent-soft px-2.5 text-[12.5px] font-semibold text-accent-deep transition-colors hover:bg-accent hover:text-white sm:px-3.5">
                        <span className="hidden sm:inline">{item.action}</span> <ChevronIcon size={12} />
                      </Link>
                    </li>
                  );
                })}
              </ul>
            )}
            {clear.length > 0 && (
              <p className="mt-2.5 flex flex-wrap items-center gap-1.5 text-[12px] text-paper-text-faint">
                <span>All clear:</span>
                {clear.map((label) => (
                  <span key={label} className="rounded-full bg-paper-dim px-2.5 py-1 text-paper-text-muted">{label}</span>
                ))}
              </p>
            )}
          </section>

          {/* 4. Leads, ranked, with the next step one click away */}
          {can.leads && (
            <section aria-labelledby="leads-first">
              <div className="mb-3 flex items-baseline justify-between">
                <h2 id="leads-first" className="font-display text-[17px] font-bold text-paper-text">Leads to work first</h2>
                <Link href="/admin/leads" className="text-[12.5px] font-semibold text-accent-deep hover:underline">All leads</Link>
              </div>
              {ranked.length === 0 ? (
                <p className="rounded-2xl border border-paper-line bg-card px-5 py-5 text-[13.5px] text-paper-text-muted">No open leads. New enquiries land here, ranked.</p>
              ) : (
                <ul className="divide-y divide-paper-line overflow-hidden rounded-2xl border border-paper-line bg-card">
                  {ranked.slice(0, 6).map((row, index) => {
                    const action = stepAction(row);
                    const lead = row.lead;
                    return (
                      <li key={lead.id} className="flex items-center gap-3 px-4 py-3 lg:px-5">
                        <span className={`w-12 shrink-0 rounded-lg py-1 text-center text-[11px] font-bold ${TIER[row.tier]}`}>{row.tierLabel}</span>
                        <Link href={`/admin/leads/${lead.id}`} className="min-w-0 flex-1">
                          <span className="block truncate text-[14px] font-semibold text-paper-text hover:text-accent-deep">
                            {lead.name}
                            {lead.destination && <span className="font-normal text-paper-text-muted"> · {lead.destination}</span>}
                          </span>
                          <span className="block truncate text-[12.5px] text-paper-text-muted">
                            {[row.next.why, ...row.reasons.filter((r) => r !== row.next.why)].filter(Boolean).slice(0, 2).join(" · ")}
                          </span>
                        </Link>
                        <a
                          href={action.href}
                          {...(action.external ? { target: "_blank", rel: "noopener noreferrer" } : {})}
                          className={`inline-flex h-9 shrink-0 items-center rounded-xl px-3.5 text-[12.5px] font-semibold transition-colors ${
                            index === 0 ? "bg-lime text-accent-deep hover:brightness-95" : "bg-accent text-white hover:bg-accent-deep"
                          }`}
                        >
                          {action.label}
                        </a>
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>
          )}
        </div>

        {/* 5. The next two weeks */}
        {seesTrips && (
          <aside aria-labelledby="next-14" className="min-w-0">
            <div className="mb-3 flex items-baseline justify-between">
              <h2 id="next-14" className="font-display text-[17px] font-bold text-paper-text">Next 14 days</h2>
              <Link href="/admin/departures" className="text-[12.5px] font-semibold text-accent-deep hover:underline">All departures</Link>
            </div>
            {departures.length === 0 ? (
              <p className="rounded-2xl border border-paper-line bg-card px-5 py-5 text-[13.5px] text-paper-text-muted">No departures in the next two weeks.</p>
            ) : (
              <ul className="divide-y divide-paper-line overflow-hidden rounded-2xl border border-paper-line bg-card">
                {departures.slice(0, 9).map((d) => (
                  <li key={d.id}>
                    <Link href={`/admin/departures/${d.tripSlug}`} className="block px-4 py-3 transition-colors hover:bg-paper">
                      <span className="flex items-baseline justify-between gap-3">
                        <span className="truncate text-[13.5px] font-semibold text-paper-text">{d.tripTitle}</span>
                        <span className="shrink-0 font-mono text-[11px] text-paper-text-muted">{dayLabel(d.start)}</span>
                      </span>
                      <span className="mt-2 flex items-center gap-3">
                        <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-paper-dim">
                          <span className={`block h-full rounded-full ${d.atRisk ? "bg-flare" : d.fill >= 0.85 ? "bg-lime" : "bg-accent"}`} style={{ width: `${Math.max(3, Math.round(d.fill * 100))}%` }} />
                        </span>
                        <span className="shrink-0 whitespace-nowrap text-right font-mono text-[11px] text-paper-text-muted">
                          {d.capacity ? `${d.taken}/${d.capacity} seats` : "No seats set"}
                        </span>
                      </span>
                      {(d.atRisk || d.guaranteed) && (
                        <span className={`mt-1.5 inline-block text-[11.5px] font-semibold ${d.atRisk ? "text-flare" : "text-good"}`}>
                          {d.atRisk ? "Short of its group size" : "Guaranteed to run"}
                        </span>
                      )}
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </aside>
        )}
      </div>
    </div>
  );
}
