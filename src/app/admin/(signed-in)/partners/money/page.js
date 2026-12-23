import Link from "next/link";
import { redirect } from "next/navigation";
import BookingMoney from "@/components/partner/booking-money";
import RecordPayout from "@/components/partner/admin/record-payout";
import { currentUser } from "@/lib/cms/auth";
import { canRecordPayouts, userCan } from "@/lib/crm/schema";
import { ledgerBoard } from "@/lib/marketplace/ledger";
import { MISSING_LABELS, inr, trancheState } from "@/lib/marketplace/ledger-shared";
import { shortDate } from "@/lib/partners/view";

export const metadata = { title: "Partner money" };
export const dynamic = "force-dynamic";

const todayIst = () => new Date(Date.now() + 5.5 * 3_600_000).toISOString().slice(0, 10);

const CHIP = {
  good: "bg-good/10 text-good",
  warn: "bg-lime text-accent-deep",
  danger: "bg-danger/10 text-danger",
  muted: "bg-paper-dim text-paper-text-muted",
};

/**
 * What every agent is owed, by departure: balances before the trip, booking
 * amounts after it. Staff pay from the bank and record the UTR here; the
 * agent sees the same lines on their Money tab.
 */
export default async function PartnerMoneyPage() {
  const user = await currentUser();
  const canRecord = canRecordPayouts(user);
  const seesPartners = userCan(user, "partners.read");
  if (!seesPartners && !canRecord) redirect("/admin");
  const today = todayIst();
  const board = await ledgerBoard({ now: today }).catch((error) => {
    console.error("[partner money]", error);
    return null;
  });

  const sum = (pick) => (board ?? []).reduce((s, l) => s + l.totals[pick], 0);
  const settings = board?.[0]?.settings;

  return (
    <div className="mx-auto max-w-[1040px]">
      <header className="mb-6">
        {seesPartners && <Link href="/admin/partners" className="text-[12px] font-medium text-paper-text-faint hover:text-accent">
          Partners
        </Link>}
        <h1 className="mt-1 font-display text-[22px] font-bold text-paper-text lg:text-[26px]">Partner money</h1>
        <p className="mt-1 max-w-[62ch] text-[13.5px] text-paper-text-muted">
          Travellers pay agents the balance directly. YaadiGo keeps its fee from the booking amounts and settles the rest after the trip
          {settings ? ` (${settings.heldDaysAfter} days after it ends)` : ""}. Bookings paid in full go to the agent before the trip, once the
          cancellation policy gives no refund. Pay agents from the bank, then mark each part settled here with the bank reference, so the trail stays in one place.
        </p>
      </header>

      <dl className="mb-8 grid grid-cols-3 gap-px overflow-hidden rounded-2xl border border-paper-line bg-paper-line">
        {[
          ["Due now", sum("dueNow"), "text-accent-deep"],
          ["Coming up", sum("upcoming"), "text-paper-text"],
          ["Settled", sum("paid"), "text-paper-text-muted"],
        ].map(([label, value, tone]) => (
          <div key={label} className="min-w-0 bg-card px-3 py-3 sm:px-4">
            <dt className="text-[11.5px] font-medium text-paper-text-faint">{label}</dt>
            <dd className={`mt-0.5 truncate font-display text-[15px] font-bold tabular-nums sm:text-[20px] lg:text-[24px] ${tone}`}>{inr(value)}</dd>
          </div>
        ))}
      </dl>

      {board === null ? (
        <p className="text-[13.5px] text-danger">The ledger couldn&apos;t be read just now. Refresh to try again.</p>
      ) : board.length === 0 ? (
        <p className="border-t border-paper-line py-4 text-[13.5px] text-paper-text-muted">
          No partner bookings with money on them yet. They show here once a traveller pays.
        </p>
      ) : (
        <div className="flex flex-col gap-8">
          {board.map(({ agent, entries, totals, payouts }) => (
            <section key={agent.id} aria-labelledby={`agent-${agent.id}`}>
              <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2">
                <h2 id={`agent-${agent.id}`} className="text-[15px] font-semibold text-paper-text">
                  {seesPartners ? <Link href={`/admin/partners/${agent.id}`} className="hover:text-accent">
                    {agent.businessName}
                  </Link> : agent.businessName}
                </h2>
                <p className="text-[12.5px] tabular-nums text-paper-text-muted">
                  {totals.dueNow > 0 ? <strong className="font-semibold text-accent-deep">{inr(totals.dueNow)} due now · </strong> : null}
                  {inr(totals.upcoming)} coming · {inr(totals.paid)} settled
                </p>
              </div>
              <ul className="divide-y divide-paper-line border-y border-paper-line">
                {entries
                  .filter((e) => e.statement.rows.length > 0)
                  .map(({ tripSlug, tripTitle, departure, statement }) => (
                    <li key={departure.id} className="grid gap-3 py-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)] lg:gap-8">
                      <div className="min-w-0">
                        <p className="truncate text-[14px] font-semibold text-paper-text">{tripTitle ?? tripSlug}</p>
                        <p className="text-[12.5px] text-paper-text-muted">
                          {shortDate(departure.start)} · {statement.travellers} travelling
                        </p>
                        <p className="mt-2 text-[12.5px] tabular-nums text-paper-text-muted">
                          {inr(statement.collected)} paid to YaadiGo, {inr(statement.deductions)} YaadiGo&apos;s fee
                          {statement.direct > 0 ? `, ${inr(statement.direct)} paid to the agent directly` : ""}
                        </p>
                        {statement.owedByAgent > 0 && (
                          <p className="mt-1.5 rounded-lg bg-warn-soft px-2.5 py-1.5 text-[12px] text-paper-text">
                            The agent owes YaadiGo {inr(statement.owedByAgent)}: the fee is more than the booking amounts held.
                          </p>
                        )}
                        {statement.missing.map((m) => (
                          <p key={m} className="mt-1.5 rounded-lg bg-warn-soft px-2.5 py-1.5 text-[12px] text-paper-text">
                            {MISSING_LABELS[m]}
                          </p>
                        ))}
                        <BookingMoney rows={statement.rows} className="mt-2" />
                        <SettledTrail payouts={payouts.filter((p) => p.tripSlug === tripSlug && p.departureId === departure.id)} />
                      </div>
                      <ul className="flex flex-col gap-2.5">
                        {statement.tranches.filter((t) => t.paise > 0 || t.paid > 0).map((t) => {
                          const state = trancheState(t, today);
                          return (
                            <li key={t.kind} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1.5 sm:grid-cols-[minmax(0,1fr)_auto_auto]">
                              <div className="flex min-w-0 items-center gap-2">
                                <span className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold ${CHIP[state.tone]}`}>{state.word}</span>
                                <span className="truncate text-[13px] text-paper-text">{t.label}</span>
                              </div>
                              <span className="text-right text-[13px] font-semibold tabular-nums text-paper-text">
                                {inr(t.paise)}
                                <span className="block text-[11px] font-normal text-paper-text-faint">
                                  {t.paid > 0 ? `${inr(t.paid)} settled · ` : ""}by {shortDate(t.dueOn)}
                                </span>
                              </span>
                              {canRecord && t.owed > 0 && statement.missing.length === 0 && (
                                <RecordPayout
                                  agentId={agent.id}
                                  tripSlug={tripSlug}
                                  departureId={departure.id}
                                  tranche={t.kind}
                                  owed={t.owed}
                                  label={`${tripTitle}, ${t.label}`}
                                />
                              )}
                            </li>
                          );
                        })}
                      </ul>
                    </li>
                  ))}
              </ul>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}

/** The payment trail for one departure: each part marked settled, with its bank reference and who marked it. */
function SettledTrail({ payouts }) {
  if (!payouts.length) return null;
  return (
    <ul className="mt-2 flex flex-col gap-1 text-[12px] text-paper-text-muted">
      {payouts.map((p) => (
        <li key={p.id} className="tabular-nums">
          <span className={Number(p.amountPaise) < 0 ? "text-danger" : "text-paper-text"}>{inr(Number(p.amountPaise))}</span>
          {` ${p.tranche === "before" ? "full payments" : "booking amounts"} · sent ${shortDate(p.paidOn)} · UTR ${p.reference} · marked by ${p.recordedByName}`}
          {p.note ? ` · ${p.note}` : ""}
        </li>
      ))}
    </ul>
  );
}
