import Link from "next/link";
import { EmptyState } from "@/components/pulse/ui";
import LeadMarket from "@/components/partner/lead-market";
import { leadMarket } from "@/lib/marketplace/lead-sales";
import { BUDGET_FILTERS, CREDIT_REASONS, FRESHNESS, PROGRESS, SOURCE_LABELS, TRIP_TYPES } from "@/lib/marketplace/leads-shared";
import { currentAgent } from "@/lib/partners/session";

export const metadata = { title: "Leads" };
export const dynamic = "force-dynamic";

const plain = (row) => JSON.parse(JSON.stringify(row));
const KEYS = ["q", "month", "budget", "type", "source", "minPeople", "fresh"];
const pick = "h-10 rounded-2xl bg-mist-card px-3 text-[13px] ring-1 ring-haze";

/**
 * Checked custom-trip enquiries YaadiGo sells to agents. Before buying an
 * agent sees the request with no contact details; buying unlocks the
 * traveller's name, phone and email. A bad lead reported within the window
 * gets its credits back, so the agent can pick another.
 */
export default async function PartnerLeads({ searchParams }) {
  const params = (await searchParams) ?? {};
  const filters = Object.fromEntries(KEYS.map((k) => [k, typeof params[k] === "string" ? params[k].trim() : ""]).filter(([, v]) => v));
  const agent = await currentAgent();
  const market = await leadMarket(agent, { filters });
  const filtering = Object.keys(filters).length > 0;

  return (
    <>
      <section className="rounded-[28px] bg-night p-5 text-night-text">
        <h1 className="font-grotesk text-[26px] font-extrabold leading-tight">Leads</h1>
        <p className="mt-1 text-[13.5px] text-night-mute">
          Travellers who want a trip made for them. YaadiGo checks each one by WhatsApp or call before it shows here.
        </p>
        <div className="mt-4 flex items-end justify-between gap-3">
          <div>
            <p className="text-[11.5px] text-night-mute">Your credits</p>
            <p className="font-grotesk text-[28px] font-bold tabular-nums">{market.balance}</p>
          </div>
          <p className="max-w-[60%] text-right text-[12px] leading-snug text-night-mute">
            Credits come in packs of 50, 100 or 200 leads from the YaadiGo team. Wrong number or already booked? Report it within{" "}
            {market.badLeadHours} hours and pick another.
          </p>
        </div>
      </section>

      {agent.status !== "approved" ? (
        <div className="mt-6">
          <EmptyState title="Leads open once you're approved">We’ll let you know as soon as your account is checked.</EmptyState>
        </div>
      ) : (
        <>
          <form method="get" className="mt-5 grid grid-cols-2 gap-2 sm:grid-cols-4" aria-label="Filter leads">
            <input name="q" defaultValue={filters.q ?? ""} placeholder="Destination" className={`${pick} col-span-2`} />
            <input name="month" type="month" defaultValue={filters.month ?? ""} aria-label="Travel month" className={pick} />
            <input name="minPeople" inputMode="numeric" defaultValue={filters.minPeople ?? ""} placeholder="Min people" className={pick} />
            <select name="budget" defaultValue={filters.budget ?? ""} aria-label="Budget per person" className={pick}>
              <option value="">Any budget</option>
              {BUDGET_FILTERS.map((b) => (
                <option key={b.value} value={b.value}>
                  {b.label}
                </option>
              ))}
            </select>
            <select name="type" defaultValue={filters.type ?? ""} aria-label="Trip type" className={pick}>
              <option value="">Any trip type</option>
              {TRIP_TYPES.map((t) => (
                <option key={t.value} value={t.value}>
                  {t.label}
                </option>
              ))}
            </select>
            <select name="source" defaultValue={filters.source ?? ""} aria-label="Where it came from" className={pick}>
              <option value="">Any source</option>
              {Object.entries(SOURCE_LABELS).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
            <select name="fresh" defaultValue={filters.fresh ?? ""} aria-label="How new" className={pick}>
              <option value="">Any time</option>
              {FRESHNESS.map((f) => (
                <option key={f.value} value={f.value}>
                  {f.label}
                </option>
              ))}
            </select>
            <div className="col-span-2 flex items-center gap-3 sm:col-span-4">
              <button type="submit" className="tap h-10 rounded-2xl bg-night px-5 text-[13.5px] font-semibold text-night-text">
                Show leads
              </button>
              {filtering && (
                <>
                  <span className="text-[12.5px] text-graphite-mute">
                    {market.forSale.length} of {market.totalForSale}
                  </span>
                  <Link href="/partner/leads" className="text-[12.5px] font-semibold text-graphite-mute underline">
                    Clear
                  </Link>
                </>
              )}
            </div>
          </form>
          <LeadMarket forSale={plain(market.forSale)} bought={plain(market.bought)} progress={PROGRESS} creditReasons={CREDIT_REASONS} />
        </>
      )}
    </>
  );
}
