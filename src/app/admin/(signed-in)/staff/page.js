import Link from "next/link";
import { redirect } from "next/navigation";
import { currentUser } from "@/lib/cms/auth";
import { userCan, money } from "@/lib/crm/schema";
import { PERIOD_OPTIONS, resolvePeriod, istDateKey } from "@/lib/crm/periods";
import { buildStaffReport, buildToday, buildMonthSheet, buildActivity } from "@/lib/crm/staff-report";
import { getStaffRules } from "@/lib/crm/attendance";
import { listUsers } from "@/lib/cms/users";
import { monthRange, STATUS_LETTER, PLACE_LABELS, mapLink } from "@/lib/crm/staff-shared";
import StaffRulesForm from "@/components/cms/staff-rules-form";

export const metadata = { title: "Staff" };
export const dynamic = "force-dynamic";

const VIEWS = [
  { key: "report", label: "Report" },
  { key: "today", label: "Today" },
  { key: "attendance", label: "Attendance" },
  { key: "activity", label: "Activity" },
  { key: "rules", label: "Rules" },
];

const num = (n) => (n === null || n === undefined ? "—" : Number(n).toLocaleString("en-IN"));
const time = (iso) =>
  iso ? new Date(iso).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit", timeZone: "Asia/Kolkata" }) : "—";
const when = (iso) =>
  new Date(iso).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit", timeZone: "Asia/Kolkata" });
const modeLabel = (m) => (m === "home" ? "WFH" : "Office");
function minutes(v) {
  if (v === null || v === undefined) return "—";
  if (v < 60) return `${v}m`;
  if (v < 1440) return `${Math.round(v / 60)}h`;
  return `${Math.round(v / 1440)}d`;
}

const STATUS_STYLE = {
  present: "bg-good/15 text-good",
  late: "bg-warn/20 text-paper-text",
  half: "bg-warn/20 text-paper-text",
  absent: "bg-danger/15 text-danger",
  off: "text-paper-text-faint",
};
const STATUS_WORD = { present: "On time", late: "Late", half: "Half day", absent: "Absent", off: "Day off", "not-in": "Not in yet", upcoming: "" };

function Stat({ label, value, sub }) {
  return (
    <div>
      <p className="font-mono text-[9.5px] uppercase tracking-[0.1em] text-paper-text-faint">{label}</p>
      <p className="font-display text-[16px] font-bold leading-tight text-paper-text">{value}</p>
      {sub ? <p className="text-[11px] text-paper-text-muted">{sub}</p> : null}
    </div>
  );
}

/**
 * Staff — what each team member did, when they worked and what they earned.
 *
 * Sales figures reuse the Reports scorecard so the two pages agree. Attendance
 * is the Office / WFH check-in on the Overview page. Each mode proves a
 * different thing, and the page says so plainly (see the note at the bottom).
 */
export default async function StaffPage({ searchParams }) {
  const user = await currentUser();
  if (!userCan(user, "team.read")) redirect("/admin");
  const canEdit = userCan(user, "team.write");

  const raw = (await searchParams) ?? {};
  const params = Object.fromEntries(Object.entries(raw).map(([k, v]) => [k, Array.isArray(v) ? v[0] : v]));
  const view = VIEWS.some((v) => v.key === params.view) ? params.view : "report";
  const period = resolvePeriod(params.period ?? "month", { from: params.from, to: params.to });
  const monthKey = /^\d{4}-\d{2}$/.test(params.month ?? "") ? params.month : istDateKey(new Date()).slice(0, 7);

  const href = (patch) => {
    const usp = new URLSearchParams();
    const base = { view, period: period.key, from: params.from, to: params.to, month: params.month, person: params.person };
    for (const [k, v] of Object.entries({ ...base, ...patch })) if (v) usp.set(k, v);
    return `?${usp.toString()}`;
  };
  const exportHref = () => {
    const usp = new URLSearchParams();
    for (const [k, v] of Object.entries({ period: period.key, from: params.from, to: params.to, month: view === "attendance" ? monthKey : null, person: params.person }))
      if (v) usp.set(k, v);
    return `/api/admin/staff/export?${usp.toString()}`;
  };
  const chip = (active) =>
    `shrink-0 rounded-full border px-3 py-1.5 text-[12px] font-semibold ${
      active ? "border-ink bg-ink text-ink-text" : "border-paper-line-strong text-paper-text-muted hover:border-accent"
    }`;
  const fieldCls = "rounded-xl border border-paper-line-strong bg-card px-3 py-2 text-[13px] text-paper-text";

  const periodPicker = (
    <>
      <div className="-mx-1 mt-3 flex gap-1.5 overflow-x-auto px-1 pb-1">
        {PERIOD_OPTIONS.filter((p) => p.key !== "custom").map((p) => (
          <Link key={p.key} href={href({ period: p.key, from: null, to: null })} className={chip(period.key === p.key)}>
            {p.label}
          </Link>
        ))}
      </div>
      <details className="mt-1.5" open={period.key === "custom"}>
        <summary className="cursor-pointer text-[12px] font-semibold text-paper-text-muted">Custom dates</summary>
        <form method="get" className="mt-2 flex flex-wrap items-center gap-2">
          <input type="hidden" name="view" value={view} />
          <input type="hidden" name="period" value="custom" />
          {params.person ? <input type="hidden" name="person" value={params.person} /> : null}
          <input type="date" name="from" required defaultValue={params.from ?? ""} className={fieldCls} />
          <span className="text-[12px] text-paper-text-faint">to</span>
          <input type="date" name="to" required defaultValue={params.to ?? ""} className={fieldCls} />
          <button type="submit" className="rounded-xl border border-paper-line-strong px-3 py-2 text-[12.5px] font-bold text-paper-text">
            Show
          </button>
        </form>
      </details>
    </>
  );

  let body = null;

  if (view === "report") {
    const report = await buildStaffReport({ period });
    const noRule = !report.rules.incentive.percent && !report.rules.incentive.perBooking;
    body = (
      <>
        {periodPicker}
        {noRule ? (
          <p className="mt-3 text-[12px] text-paper-text-muted">
            Incentives show ₹0 until you set a rate in <Link href={href({ view: "rules" })} className="font-semibold underline">Rules</Link>.
          </p>
        ) : null}
        <div className="mt-3 flex flex-col gap-2.5">
          {report.rows.length === 0 ? <p className="text-[13px] text-paper-text-muted">No team members yet. Invite them from Team.</p> : null}
          {report.rows.map((r) => (
            <article key={r.id} className="rounded-2xl border border-paper-line bg-card px-4 py-3.5">
              <header className="flex flex-wrap items-baseline justify-between gap-2">
                <h2 className="font-display text-[16px] font-bold text-paper-text">
                  {r.name} <span className="font-mono text-[10px] font-normal uppercase text-paper-text-faint">{r.role}{r.active ? "" : " · inactive"}</span>
                </h2>
                <Link href={href({ view: "activity", person: r.id })} className="text-[12px] font-semibold text-paper-text-muted underline">
                  What they did
                </Link>
              </header>
              <div className="mt-2.5 grid grid-cols-2 gap-x-4 gap-y-2.5 sm:grid-cols-4 lg:grid-cols-6">
                <Stat label="Leads" value={num(r.assigned)} sub={`${r.contacted} contacted · ${r.converted} won`} />
                <Stat label="First reply" value={minutes(r.firstReplyMinutes)} sub="median" />
                <Stat label="Bookings" value={num(r.bookings)} sub={`${r.quotesSent} quotes sent`} />
                <Stat label="Sales booked" value={money(r.bookedValue)} sub={r.target ? `${r.targetPercent}% of ${money(r.target)}` : "no target set"} />
                <Stat label="Collected" value={money(r.collected)} />
                <Stat
                  label="Follow-ups"
                  value={`${r.followUps.done} of ${r.followUps.due}`}
                  sub={r.followUps.missed ? `${r.followUps.missed} missed` : r.followUps.due ? "none missed" : "none due"}
                />
                <Stat label="Days present" value={`${r.attendance.present} of ${r.attendance.workDays}`} sub={`${r.attendance.office} office · ${r.attendance.home} WFH`} />
                <Stat label="Late / half / absent" value={`${r.attendance.late} / ${r.attendance.half} / ${r.attendance.absent}`} />
                <Stat label="Hours" value={num(r.attendance.hours)} sub={`app open ${r.appHours}h · avg in ${r.attendance.averageCheckIn ?? "—"}`} />
                <Stat label="CRM actions" value={num(r.actions)} sub={`${r.leadsTouched} leads worked`} />
                <Stat
                  label="Incentive"
                  value={money(r.incentive.amount)}
                  sub={r.incentive.needsTarget ? "set a monthly target in Team" : r.incentive.ruleSet ? "under your rule" : "no rule set"}
                />
              </div>
            </article>
          ))}
        </div>
      </>
    );
  }

  if (view === "today") {
    const people = await buildToday();
    body = (
      <div className="mt-4 flex flex-col gap-2">
        {people.map((p) => {
          const r = p.record;
          return (
            <div key={p.id} className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-paper-line bg-card px-4 py-3">
              <div>
                <p className="text-[14px] font-bold text-paper-text">{p.name}</p>
                <p className="text-[12px] text-paper-text-muted">
                  {r
                    ? `${modeLabel(r.mode)} · in ${time(r.checkInAt)}${r.checkOutAt ? ` · out ${time(r.checkOutAt)}` : " · still in"} · ${p.day.hours}h`
                    : "No check-in today"}
                  {r?.place ? ` · ${PLACE_LABELS[r.place] ?? r.place}${Number.isFinite(r.meters) ? ` (${r.meters} m from office)` : ""}` : ""}
                  {r?.mode === "home" ? ` · app open ${Math.round((r.appMinutes ?? 0) / 6) / 10}h` : ""}
                  {` · ${p.actions} CRM action${p.actions === 1 ? "" : "s"}`}
                </p>
                {mapLink(r?.inLocation) || mapLink(r?.outLocation) ? (
                  <p className="mt-0.5 flex gap-3 text-[12px]">
                    {mapLink(r?.inLocation) ? <a href={mapLink(r.inLocation)} target="_blank" rel="noreferrer" className="font-semibold underline text-paper-text-muted">Check-in on map</a> : null}
                    {mapLink(r?.outLocation) ? <a href={mapLink(r.outLocation)} target="_blank" rel="noreferrer" className="font-semibold underline text-paper-text-muted">Check-out on map</a> : null}
                  </p>
                ) : null}
              </div>
              <span className={`rounded-full px-2.5 py-1 text-[11.5px] font-bold ${STATUS_STYLE[p.day.status] ?? "text-paper-text-faint"}`}>
                {STATUS_WORD[p.day.status] ?? ""}
              </span>
            </div>
          );
        })}
      </div>
    );
  }

  if (view === "attendance") {
    const range = monthRange(monthKey);
    const sheet = await buildMonthSheet(range);
    body = (
      <>
        <form method="get" className="mt-3 flex flex-wrap items-center gap-2">
          <input type="hidden" name="view" value="attendance" />
          <input type="month" name="month" defaultValue={monthKey} className={fieldCls} />
          <button type="submit" className="rounded-xl border border-paper-line-strong px-3 py-2 text-[12.5px] font-bold text-paper-text">Show</button>
        </form>
        <p className="mt-2 text-[11.5px] text-paper-text-faint">P on time · L late · H half day · A absent · – day off. A small “w” means work from home.</p>
        <div className="mt-2 overflow-x-auto rounded-2xl border border-paper-line bg-card">
          <table className="min-w-full border-collapse text-[11.5px]">
            <thead>
              <tr>
                <th className="sticky left-0 bg-card px-3 py-2 text-left font-semibold text-paper-text">Name</th>
                {sheet.keys.map((k) => (
                  <th key={k} className="px-1 py-2 font-mono font-normal text-paper-text-faint">{Number(k.slice(8))}</th>
                ))}
                <th className="px-2 py-2 text-left font-semibold text-paper-text">Totals</th>
              </tr>
            </thead>
            <tbody>
              {sheet.people.map((p) => (
                <tr key={p.id} className="border-t border-paper-line">
                  <td className="sticky left-0 whitespace-nowrap bg-card px-3 py-1.5 font-semibold text-paper-text">{p.name}</td>
                  {p.days.map((d) => (
                    <td key={d.date} className="px-0.5 py-1.5 text-center">
                      <span
                        title={d.record ? `${modeLabel(d.mode)} · in ${time(d.record.checkInAt)} · out ${time(d.record.checkOutAt)} · ${d.hours}h` : STATUS_WORD[d.status]}
                        className={`inline-block min-w-[22px] rounded px-1 py-0.5 font-bold ${STATUS_STYLE[d.status] ?? ""}`}
                      >
                        {STATUS_LETTER[d.status] ?? ""}
                        {d.record && d.mode === "home" ? <sub className="font-normal">w</sub> : null}
                      </span>
                    </td>
                  ))}
                  <td className="whitespace-nowrap px-2 py-1.5 text-paper-text-muted">
                    {p.summary.present} in ({p.summary.office} office, {p.summary.home} WFH) · {p.summary.late} late · {p.summary.half} half · {p.summary.absent} absent · {p.summary.hours}h
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </>
    );
  }

  if (view === "activity") {
    const [items, users] = await Promise.all([buildActivity({ period, userId: params.person || undefined }), listUsers({ includeInactive: true })]);
    body = (
      <>
        {periodPicker}
        <div className="-mx-1 mt-2 flex gap-1.5 overflow-x-auto px-1 pb-1">
          <Link href={href({ person: null })} className={chip(!params.person)}>Everyone</Link>
          {users.map((u) => (
            <Link key={u.id} href={href({ person: u.id })} className={chip(params.person === u.id)}>
              {u.name ?? u.email}
            </Link>
          ))}
        </div>
        <ul className="mt-3 flex flex-col divide-y divide-paper-line rounded-2xl border border-paper-line bg-card">
          {items.length === 0 ? <li className="px-4 py-3 text-[13px] text-paper-text-muted">Nothing logged in this period.</li> : null}
          {items.map((e) => (
            <li key={e.id} className="flex flex-wrap items-baseline justify-between gap-x-3 px-4 py-2.5">
              <p className="text-[13px] text-paper-text">
                <strong>{e.who}</strong> · {e.what}
                {e.detail ? <span className="text-paper-text-muted"> · {e.detail}</span> : null}
                {e.amount ? <span className="text-paper-text-muted"> · {money(e.amount)}</span> : null}
                {e.leadId ? (
                  <Link href={`/admin/leads/${e.leadId}`} className="ml-1 text-[12px] underline text-paper-text-muted">open lead</Link>
                ) : null}
              </p>
              <span className="font-mono text-[11px] text-paper-text-faint">{when(e.at)}</span>
            </li>
          ))}
        </ul>
      </>
    );
  }

  if (view === "rules") {
    const rules = await getStaffRules();
    body = (
      <div className="mt-4">
        <StaffRulesForm rules={rules} canEdit={canEdit} />
      </div>
    );
  }

  return (
    <>
      <header className="mb-1 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="font-display text-[26px] font-bold tracking-tight text-paper-text">Staff</h1>
          <p className="mt-1 text-[13px] text-paper-text-muted">Work, attendance and incentives for each team member.</p>
        </div>
        {view !== "rules" ? (
          <a href={exportHref()} className="rounded-xl border border-paper-line-strong px-3.5 py-2 text-[12.5px] font-bold text-paper-text">
            Download Excel
          </a>
        ) : null}
      </header>

      <nav className="-mx-1 mt-2 flex gap-1.5 overflow-x-auto px-1 pb-1" aria-label="Staff views">
        {VIEWS.map((v) => (
          <Link key={v.key} href={href({ view: v.key })} className={chip(view === v.key)}>
            {v.label}
          </Link>
        ))}
      </nav>

      {body}

      <section className="mt-8 rounded-2xl border border-paper-line bg-paper-dim px-4 py-3 text-[12px] text-paper-text-muted">
        <h2 className="font-bold text-paper-text">What each check-in can prove</h2>
        <p className="mt-1">
          Location is saved at check-in and check-out only, after each person agrees once. There is no tracking in between. A phone can be made to
          report a false location with special apps, so treat it as a strong hint, not proof.
        </p>
        <p className="mt-1">
          Office: the two points are compared with the office pin. Work from home: you see where they checked in and out, how long the app was open
          and the CRM work they logged. It can&apos;t show that they were at their desk the whole time.
        </p>
      </section>
    </>
  );
}
