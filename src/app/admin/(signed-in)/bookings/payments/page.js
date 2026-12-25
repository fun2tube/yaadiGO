import Link from "next/link";
import { redirect } from "next/navigation";
import { currentUser } from "@/lib/cms/auth";
import { listBookingsFor } from "@/lib/cms/bookings";
import { listRecords } from "@/lib/cms/records";
import { PAYMENTS } from "@/lib/crm/payments";
import { PAYMENT_VIEWS, buildPaymentRegister, paymentPeriod, refundable } from "@/lib/crm/payment-register";
import { istDateKey as day } from "@/lib/crm/periods";
import { bookingScope, money, userCan } from "@/lib/crm/schema";
import { refundOwed } from "@/lib/crm/cancel-shared";
import BookingTabs from "@/components/cms/booking-tabs";
import PaymentDates from "@/components/cms/payment-dates";
import RefundButton from "@/components/cms/refund-button";

export const metadata = { title: "Payments" };
export const dynamic = "force-dynamic";

const STATUS = {
  received: ["Received", "bg-good/10 text-good"],
  refunded: ["Refunded", "bg-danger/10 text-danger"],
  failed: ["Failed", "bg-danger/10 text-danger"],
  waiting: ["Not paid yet", "bg-lime text-accent-deep"],
  paid: ["Paid", "bg-good/10 text-good"],
  expired: ["Expired", "bg-paper-dim text-paper-text-muted"],
  discount: ["YaadiGo discount", "bg-paper-dim text-paper-text-muted"],
};

const when = (iso) =>
  iso ? new Date(iso).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit", timeZone: "Asia/Kolkata" }) : "";

/** Every payment, refund, failed try and link sent. A salesperson sees their own bookings'. */
export default async function PaymentsPage({ searchParams }) {
  const user = await currentUser();
  if (!userCan(user, "bookings.read")) redirect("/admin");
  const raw = (await searchParams) ?? {};
  const params = Object.fromEntries(Object.entries(raw).map(([k, v]) => [k, Array.isArray(v) ? v[0] : v]));
  const period = paymentPeriod(params);
  const view = PAYMENT_VIEWS.some((v) => v.key === params.view) ? params.view : "all";
  const [payments, bookings] = await Promise.all([listRecords(PAYMENTS), listBookingsFor(user)]);
  const { rows, totals } = buildPaymentRegister({ payments, bookings, period, view, query: params.q ?? "" });
  const canRefund = userCan(user, "invoices.write");
  const byId = new Map(payments.map((p) => [p.id, p]));
  const shown = rows.slice(0, 200);
  const bookingById = new Map(bookings.map((b) => [b.id, b]));
  // Cancelled, and money still to go back. Any date: it waits until it is sent.
  const toRefund = bookings
    .filter((b) => b.status === "cancelled" && b.cancellation)
    .map((b) => {
      const theirs = payments.filter((p) => p.bookingId === b.id);
      return { booking: b, owed: refundOwed(b, theirs), online: theirs.find((p) => refundable(p, payments) > 0) ?? null };
    })
    .filter((r) => r.owed > 0)
    .sort((a, b) => String(a.booking.cancellation.at).localeCompare(String(b.booking.cancellation.at)));

  const query = (patch) => {
    const usp = new URLSearchParams();
    for (const [k, v] of Object.entries({ period: period.key, view, q: params.q, from: params.from, to: params.to, ...patch })) if (v) usp.set(k, v);
    return `?${usp}`;
  };
  const chip = (on) =>
    `shrink-0 rounded-full border px-3 py-2 text-[12.5px] font-semibold ${on ? "border-ink bg-ink text-ink-text" : "border-paper-line-strong text-paper-text-muted"}`;
  const field = "h-11 rounded-xl border border-paper-line-strong bg-card px-3 text-[13.5px] text-paper-text";
  const cards = [
    ["Received", money(totals.received), `${totals.receivedCount} payment${totals.receivedCount === 1 ? "" : "s"}`],
    ["Refunded", money(totals.refunded), `${totals.refundedCount} refund${totals.refundedCount === 1 ? "" : "s"}`],
    ["Kept", money(totals.net), "received less refunds"],
    ["Asked for, not paid", money(totals.waiting), `${totals.waitingCount} open · ${totals.failedCount} failed`],
  ];

  return (
    <>
      <header className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="font-display text-[26px] font-bold tracking-tight text-paper-text">Bookings</h1>
          <p className="mt-1 text-[13.5px] leading-relaxed text-paper-text-muted">
            {bookingScope(user) === null ? "Money in and money back, for every booking." : "Money in and money back, for your bookings."}
          </p>
        </div>
      </header>
      <div className="mb-3"><BookingTabs active="payments" /></div>


      {toRefund.length > 0 && (
        <section className="mb-4 rounded-2xl border border-danger/40 bg-card p-4">
          <h2 className="text-[15px] font-bold text-paper-text">Refunds to send ({toRefund.length})</h2>
          <ul className="mt-2 divide-y divide-paper-line">
            {(params.refunds === "all" ? toRefund : toRefund.slice(0, 3)).map(({ booking: b, owed, online }) => (
              <li key={b.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                <div className="min-w-0">
                  <Link href={`/admin/bookings/${b.id}`} className="text-[14px] font-semibold text-paper-text hover:text-accent">{b.name || b.reference}</Link>
                  <p className="text-[12.5px] text-paper-text-muted">{b.reference} · {b.tripTitle} · cancelled by {b.cancellation.by === "customer" ? "the customer" : "us"}, {when(b.cancellation.at)}</p>
                </div>
                <p className="text-[15px] font-bold tabular-nums text-danger">{money(owed)}</p>
                {canRefund && (online
                  ? <RefundButton paymentId={online.id} left={refundable(online, payments)} owed={owed} cancelled name={b.name} />
                  : <p className="w-full text-[12.5px] text-paper-text-muted">Not paid online. Send it by hand, then record the refund on the booking.</p>)}
              </li>
            ))}
          </ul>
          {toRefund.length > 3 && params.refunds !== "all" && (
            <Link href={query({ refunds: "all" })} className="mt-1 inline-flex min-h-10 items-center text-[13.5px] font-bold text-accent-deep">Show all {toRefund.length}, oldest first</Link>
          )}
        </section>
      )}

      <div className="grid gap-2 sm:grid-cols-2">
        <form method="get" className="flex gap-2">
          <input type="hidden" name="view" value={view} />
          <input type="search" name="q" aria-label="Search" defaultValue={params.q ?? ""} placeholder="Name, phone or booking" className="h-11 min-w-0 flex-1 rounded-xl border border-paper-line-strong bg-card px-3 text-[13.5px] text-paper-text" />
          <button type="submit" className="h-11 rounded-xl bg-ink px-4 text-[13px] font-bold text-ink-text">Find</button>
        </form>
        <PaymentDates key={period.key} period={period.key} view={view} q={params.q} from={params.from ?? (period.key === "any" ? "" : day(period.since))} to={params.to ?? (period.key === "any" ? "" : day(period.until.getTime() - 1))} />
      </div>
      {params.q && (
        <p className="mt-2 text-[12.5px] text-paper-text-muted">
          Showing “{params.q}”, {period.label.toLowerCase()}. <Link href={query({ q: null })} className="font-bold text-accent-deep">Clear</Link>
        </p>
      )}

      <dl className="mt-3 grid grid-cols-2 gap-2 lg:grid-cols-4">
        {cards.map(([label, value, sub]) => (
          <div key={label} className="rounded-2xl border border-paper-line bg-card px-4 py-3">
            <dt className="text-[12px] font-medium text-paper-text-faint">{label}</dt>
            <dd className="mt-0.5 font-display text-[20px] font-bold tabular-nums text-paper-text">{value}</dd>
            <dd className="text-[12px] text-paper-text-muted">{sub}</dd>
          </div>
        ))}
      </dl>

      <div className="-mx-1 mt-4 flex gap-1.5 overflow-x-auto px-1 pb-1">
        {PAYMENT_VIEWS.map((v) => (
          <Link key={v.key} href={query({ view: v.key })} className={chip(view === v.key)}>{v.label}</Link>
        ))}
      </div>

      {shown.length === 0 ? (
        <p className="mt-3 rounded-2xl border border-dashed border-paper-line-strong p-6 text-center text-[13.5px] text-paper-text-muted">Nothing in these dates.</p>
      ) : (
        <ul className="mt-3 divide-y divide-paper-line rounded-2xl border border-paper-line bg-card">
          {shown.map((r) => {
            const [word, tone] = STATUS[r.status] ?? [r.status, ""];
            const left = canRefund && r.type === "payment" ? refundable(byId.get(r.id), payments) : 0;
            return (
              <li key={`${r.type}-${r.id}`} className="px-4 py-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <Link href={`/admin/bookings/${r.bookingId}`} className="text-[14px] font-semibold text-paper-text hover:text-accent">{r.name || r.bookingReference}</Link>
                    <p className="truncate text-[12.5px] text-paper-text-muted">{r.bookingReference} · {r.trip}</p>
                    <p className="text-[12px] text-paper-text-faint">{[when(r.at), r.method, r.by && `by ${r.by}`].filter(Boolean).join(" · ")}</p>
                    {r.reference && <p className="break-all font-mono text-[11px] text-paper-text-faint">{r.reference}</p>}
                    {r.detail && <p className="text-[12px] text-danger">{r.detail}</p>}
                  </div>
                  <div className="shrink-0 text-right">
                    <p className={`text-[15px] font-bold tabular-nums ${r.type === "payment" ? "text-good" : r.type === "refund" ? "text-danger" : "text-paper-text-muted"}`}>
                      {r.amount < 0 ? "−" : ""}{money(Math.abs(r.amount))}
                    </p>
                    <span className={`mt-1 inline-block rounded-md px-2 py-0.5 text-[11px] font-semibold ${tone}`}>{word}</span>
                  </div>
                </div>
                {left > 0 && <div className="mt-2 flex justify-end"><RefundButton paymentId={r.id} left={left} owed={refundOwed(bookingById.get(r.bookingId), payments.filter((p) => p.bookingId === r.bookingId))} cancelled={bookingById.get(r.bookingId)?.status === "cancelled"} name={r.name} /></div>}
              </li>
            );
          })}
        </ul>
      )}
      <div className="mt-3">
        <a href={`/api/admin/payments/export${query({})}`} className="inline-block rounded-xl border border-paper-line-strong px-3.5 py-2.5 text-[12.5px] font-bold text-paper-text">
          Download for Excel
        </a>
      </div>
      {rows.length > shown.length && (
        <p className="mt-2 text-[12.5px] text-paper-text-muted">Showing the newest {shown.length} of {rows.length}. The download has them all.</p>
      )}
    </>
  );
}
