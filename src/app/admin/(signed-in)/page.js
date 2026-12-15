import Link from "next/link";
import { listRecords } from "@/lib/cms/records";
import { getTrips } from "@/lib/cms/catalogue";
import { listBookings } from "@/lib/cms/bookings";
import { currentUser } from "@/lib/cms/auth";
import { buildMyDay } from "@/lib/crm/workspace";
import { userCan } from "@/lib/crm/schema";
import { listAgents, assignmentBoard } from "@/lib/partners/agents";
import { pendingReviewCount } from "@/lib/partners/offers";
import { attentionItems, upcomingDepartures } from "@/lib/admin/attention";
import MyDay from "@/components/cms/my-day";
import { ChevronIcon, CheckIcon } from "@/components/icons";

export const metadata = { title: "Overview" };
export const dynamic = "force-dynamic";

/**
 * The admin home answers one question: what needs someone today.
 *
 * Left, a ranked list of jobs, each with the one button that does it, worst
 * first. Right, the next two weeks of departures and how full each is. Counts
 * that ask nothing of anyone ("14 trips") are left to their own screens.
 * Each source loads on its own, so a partner table that isn't migrated yet
 * costs one row of the list, not the whole page.
 */

// The moment the page was rendered; one clock for every rule on it.
const renderedAt = () => Date.now();

const settle = (promise, fallback) => Promise.resolve(promise).catch(() => fallback);

const TONE = {
  danger: { dot: "bg-flare", ring: "border-flare/30", count: "text-flare" },
  warn: { dot: "bg-sun", ring: "border-sun/30", count: "text-paper-text" },
  info: { dot: "bg-accent", ring: "border-paper-line", count: "text-paper-text" },
  good: { dot: "bg-good", ring: "border-paper-line", count: "text-paper-text" },
  muted: { dot: "bg-paper-text-faint", ring: "border-paper-line", count: "text-paper-text" },
};

const rupees = (paise) => `₹${Math.round((paise ?? 0) / 100).toLocaleString("en-IN")}`;
const IST = "Asia/Kolkata";

function dayLabel(start) {
  const date = new Date(`${String(start).slice(0, 10)}T00:00:00+05:30`);
  return date.toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short", timeZone: IST });
}

function greeting(now) {
  const hour = Number(new Date(now).toLocaleString("en-GB", { hour: "numeric", hour12: false, timeZone: IST }));
  return hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";
}

export default async function AdminOverview() {
  const user = await currentUser();
  const can = {
    leads: userCan(user, "leads.read"),
    bookings: userCan(user, "bookings.read"),
    partners: userCan(user, "partners.read"),
    catalogue: userCan(user, "catalogue.read"),
  };
  const seesTrips = can.catalogue || can.bookings;

  const [leads, bookings, holds, trips, agents, board, reviews, day] = await Promise.all([
    can.leads ? settle(listRecords("leads"), []) : [],
    can.bookings ? settle(listBookings(), []) : [],
    can.bookings ? settle(listRecords("seatHolds"), []) : [],
    seesTrips ? settle(getTrips({ includeUnpublished: true }), []) : [],
    can.partners ? settle(listAgents(), []) : [],
    can.partners ? settle(assignmentBoard(), []) : [],
    can.partners ? settle(pendingReviewCount(), 0) : 0,
    userCan(user, "leads.write")
      ? settle(buildMyDay({ ownerId: userCan(user, "team.read") ? null : user.id }), null)
      : null,
  ]);

  const now = renderedAt();
  const { items, clear } = attentionItems({ can, leads, bookings, holds, trips, agents, board, reviews }, { now });
  const departures = upcomingDepartures(trips, { now, days: 14 });

  const today = new Date(now).toLocaleDateString("en-CA", { timeZone: IST });
  const istDay = (value) => (value ? new Date(value).toLocaleDateString("en-CA", { timeZone: IST }) : null);
  const leadsToday = leads.filter((l) => istDay(l.receivedAt ?? l.createdAt) === today).length;
  const owed = bookings.filter((b) => b.status === "confirmed").reduce((sum, b) => sum + (b.advance ?? 0), 0);
  const seatsTaken = departures.reduce((sum, d) => sum + d.taken, 0);
  const seatsTotal = departures.reduce((sum, d) => sum + d.capacity, 0);

  const kpis = [
    can.leads && { label: "Enquiries today", value: leadsToday, href: "/admin/leads" },
    can.bookings && {
      label: "Seat requests",
      value: bookings.filter((b) => b.status === "requested").length,
      href: "/admin/bookings",
    },
    can.bookings && { label: "Advance owed", value: rupees(owed), href: "/admin/bookings" },
    seesTrips && {
      label: "Seats taken, 14 days",
      value: seatsTotal ? `${seatsTaken}/${seatsTotal}` : "None",
      href: "/admin/departures",
    },
  ].filter(Boolean);

  const firstName = String(user?.name ?? "").split(" ")[0];

  return (
    <div className="flex flex-col gap-6 lg:gap-8">
      <header>
        <p className="font-mono text-[11px] uppercase tracking-[0.12em] text-paper-text-faint">
          {new Date(now).toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "long", timeZone: IST })}
        </p>
        <h1 className="mt-1 font-display text-[28px] font-bold tracking-tight text-paper-text lg:text-[34px]">
          {firstName ? `${greeting(now)}, ${firstName}` : "Today"}
        </h1>
        <p className="mt-1 text-[14px] text-paper-text-muted">
          {items.length === 0
            ? "Nothing is waiting on you right now."
            : `${items.length} thing${items.length === 1 ? " needs" : "s need"} you today, most urgent first.`}
        </p>
      </header>

      {kpis.length > 0 && (
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {kpis.map((kpi) => (
            <Link
              key={kpi.label}
              href={kpi.href}
              className="rounded-2xl border border-paper-line bg-card px-4 py-3.5 transition-colors hover:border-accent/40"
            >
              <span className="block text-[12px] font-semibold text-paper-text-muted">{kpi.label}</span>
              <span className="mt-1 block font-display text-[24px] font-bold leading-tight text-paper-text lg:text-[28px]">
                {kpi.value}
              </span>
            </Link>
          ))}
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_400px] lg:gap-8">
        <div className="flex min-w-0 flex-col gap-8">
          <section aria-labelledby="needs-you">
            <h2 id="needs-you" className="mb-3 font-display text-[17px] font-bold text-paper-text">
              Needs you today
            </h2>
            {items.length === 0 ? (
              <div className="flex items-center gap-3 rounded-2xl border border-paper-line bg-card px-5 py-6">
                <span className="flex h-9 w-9 items-center justify-center rounded-full bg-lime-soft text-lime-ink">
                  <CheckIcon size={16} />
                </span>
                <p className="text-[14px] text-paper-text">All clear. New requests and papers will show up here.</p>
              </div>
            ) : (
              <ul className="flex flex-col gap-2.5">
                {items.map((item) => {
                  const tone = TONE[item.tone] ?? TONE.muted;
                  return (
                    <li key={item.key} className={`flex items-center gap-3 rounded-2xl border bg-card px-4 py-3.5 lg:gap-4 lg:px-5 ${tone.ring}`}>
                      <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${tone.dot}`} aria-hidden="true" />
                      <span className={`w-9 shrink-0 font-display text-[24px] font-bold leading-none lg:text-[26px] ${tone.count}`}>
                        {item.count}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block text-[14px] font-semibold leading-snug text-paper-text">{item.title}</span>
                        {item.hint && <span className="block truncate text-[12.5px] text-paper-text-muted">{item.hint}</span>}
                      </span>
                      <Link
                        href={item.href}
                        aria-label={item.action}
                        className="inline-flex h-9 shrink-0 items-center gap-1 rounded-xl bg-accent-soft px-2.5 text-[12.5px] font-semibold text-accent-deep transition-colors hover:bg-accent hover:text-white sm:px-3.5"
                      >
                        <span className="hidden sm:inline">{item.action}</span> <ChevronIcon size={12} />
                      </Link>
                    </li>
                  );
                })}
              </ul>
            )}
            {clear.length > 0 && (
              <p className="mt-3 flex flex-wrap items-center gap-1.5 text-[12px] text-paper-text-faint">
                <span>All clear:</span>
                {clear.map((label) => (
                  <span key={label} className="rounded-full bg-paper-dim px-2.5 py-1 text-paper-text-muted">
                    {label}
                  </span>
                ))}
              </p>
            )}
          </section>

          {day && (
            <section>
              <MyDay day={day} embedded />
            </section>
          )}
        </div>

        {seesTrips && (
          <aside aria-labelledby="next-14" className="min-w-0">
            <div className="mb-3 flex items-baseline justify-between">
              <h2 id="next-14" className="font-display text-[17px] font-bold text-paper-text">
                Next 14 days
              </h2>
              <Link href="/admin/departures" className="text-[12.5px] font-semibold text-accent-deep hover:underline">
                All departures
              </Link>
            </div>
            {departures.length === 0 ? (
              <p className="rounded-2xl border border-paper-line bg-card px-5 py-6 text-[13.5px] text-paper-text-muted">
                No departures in the next two weeks.
              </p>
            ) : (
              <ul className="divide-y divide-paper-line overflow-hidden rounded-2xl border border-paper-line bg-card">
                {departures.slice(0, 10).map((d) => (
                  <li key={d.id}>
                    <Link href={`/admin/departures/${d.tripSlug}`} className="block px-4 py-3 transition-colors hover:bg-paper">
                      <span className="flex items-baseline justify-between gap-3">
                        <span className="truncate text-[13.5px] font-semibold text-paper-text">{d.tripTitle}</span>
                        <span className="shrink-0 font-mono text-[11px] text-paper-text-muted">{dayLabel(d.start)}</span>
                      </span>
                      <span className="mt-2 flex items-center gap-3">
                        <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-paper-dim">
                          <span
                            className={`block h-full rounded-full ${d.atRisk ? "bg-flare" : d.fill >= 0.85 ? "bg-good" : "bg-accent"}`}
                            style={{ width: `${Math.round(d.fill * 100)}%` }}
                          />
                        </span>
                        <span className="w-[72px] shrink-0 text-right font-mono text-[11px] text-paper-text-muted">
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
