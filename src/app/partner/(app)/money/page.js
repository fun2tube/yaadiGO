import BookingMoney from "@/components/partner/booking-money";
import { Badge, EmptyState } from "@/components/pulse/ui";
import { agentLedger } from "@/lib/marketplace/ledger";
import { MISSING_LABELS, inr, trancheState } from "@/lib/marketplace/ledger-shared";
import { currentAgent } from "@/lib/partners/session";
import { shortDate } from "@/lib/partners/view";

export const metadata = { title: "Money" };
export const dynamic = "force-dynamic";

const todayIst = () => new Date(Date.now() + 5.5 * 3_600_000).toISOString().slice(0, 10);
const TONE = { good: "good", warn: "warn", danger: "warn", muted: undefined };

/**
 * The agent's own statement: for each departure, what travellers paid, what
 * YaadiGo kept and why, and the two transfers with their dates and UTRs.
 */
export default async function PartnerMoney() {
  const agent = await currentAgent();
  const today = todayIst();
  const ledger = await agentLedger(agent.id, { now: today });
  const entries = (ledger?.entries ?? []).filter((e) => e.statement.rows.length > 0);
  const settings = ledger?.settings;

  return (
    <>
      <section className="rounded-[28px] bg-night p-5 text-night-text">
        <h1 className="font-grotesk text-[26px] font-extrabold leading-tight">Money</h1>
        <div className="mt-4 grid grid-cols-3 gap-3">
          {[
            ["Coming to you", ledger?.totals.upcoming ?? 0],
            ["Due now", ledger?.totals.dueNow ?? 0],
            ["Received", ledger?.totals.paid ?? 0],
          ].map(([label, value]) => (
            <div key={label}>
              <p className="text-[11.5px] text-night-mute">{label}</p>
              <p className="font-grotesk text-[19px] font-bold tabular-nums">{inr(value)}</p>
            </div>
          ))}
        </div>
        {settings && (
          <p className="mt-4 text-[12.5px] leading-relaxed text-night-mute">
            Travellers pay you the balance directly. YaadiGo keeps its fee from the booking amount and sends you the rest{" "}
            {settings.heldDaysAfter} days after the trip ends. When a traveller pays YaadiGo in full, your share comes before the trip, once your
            cancellation policy gives no refund.
          </p>
        )}
      </section>

      {entries.length === 0 ? (
        <div className="mt-6">
          <EmptyState title="No payments yet">When travellers pay for your departures, each one shows here with what reaches you and when.</EmptyState>
        </div>
      ) : (
        <ul className="mt-6 space-y-3">
          {entries.map(({ tripSlug, tripTitle, departure, statement }) => {
            const paid = (ledger.payouts ?? []).filter((p) => p.tripSlug === tripSlug && p.departureId === departure.id);
            return (
              <li key={departure.id} className="rounded-3xl bg-mist-card p-4 ring-1 ring-haze">
                <p className="truncate font-grotesk text-[16.5px] font-bold">{tripTitle ?? tripSlug}</p>
                <p className="text-[13px] text-graphite-mute">
                  {shortDate(departure.start)} · {statement.travellers} travelling
                </p>

                <dl className="mt-3 space-y-1 text-[13px]">
                  {statement.lines.map((line) => (
                    <div key={line.kind} className="flex justify-between gap-3">
                      <dt className="text-graphite-mute">
                        {line.label}
                        {line.rateBps != null && line.kind !== "commission" ? ` (${line.rateBps / 100}%)` : ""}
                      </dt>
                      <dd className="tabular-nums">{inr(line.paise)}</dd>
                    </div>
                  ))}
                  <div className="flex justify-between gap-3 border-t border-haze pt-1 font-semibold">
                    <dt>From YaadiGo to you</dt>
                    <dd className="tabular-nums">{inr(Math.max(0, statement.payout))}</dd>
                  </div>
                  {statement.direct > 0 && (
                    <div className="flex justify-between gap-3 text-graphite-mute">
                      <dt>Balances travellers pay you directly</dt>
                      <dd className="tabular-nums">{inr(statement.direct)}</dd>
                    </div>
                  )}
                </dl>
                {statement.owedByAgent > 0 && (
                  <p className="mt-2 rounded-xl bg-sun-soft px-3 py-2 text-[12.5px]">
                    YaadiGo&apos;s fee is {inr(statement.owedByAgent)} more than the booking amounts it holds. Please send that to YaadiGo after the trip.
                  </p>
                )}

                {statement.missing.map((m) => (
                  <p key={m} className="mt-2 rounded-xl bg-sun-soft px-3 py-2 text-[12.5px]">
                    {m === "agentGst" ? "Add your GST status on your profile so we can pay you." : MISSING_LABELS[m].replace(" (for your CA)", "")}
                  </p>
                ))}

                <BookingMoney rows={statement.rows} className="mt-3 border-t border-haze pt-3" />

                <ul className="mt-3 space-y-2">
                  {statement.tranches
                    .filter((t) => t.paise > 0)
                    .map((t) => {
                      const state = trancheState(t, today);
                      return (
                        <li key={t.kind} className="flex items-center gap-2 rounded-2xl bg-card px-3 py-2.5">
                          <div className="min-w-0 flex-1">
                            <p className="text-[13px] font-semibold">{t.label}</p>
                            <p className="text-[12px] text-graphite-mute">{t.owed === 0 ? "Sent" : `By ${shortDate(t.dueOn)}`}</p>
                          </div>
                          <span className="text-[14px] font-bold tabular-nums">{inr(t.paise)}</span>
                          <Badge tone={TONE[state.tone]}>{state.word}</Badge>
                        </li>
                      );
                    })}
                </ul>

                {paid.length > 0 && (
                  <p className="mt-2 text-[12px] text-graphite-mute">
                    {paid.map((p) => `${inr(Number(p.amountPaise))} on ${shortDate(p.paidOn)}, UTR ${p.reference}`).join(" · ")}
                  </p>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}
