import { EmptyState } from "@/components/pulse/ui";
import LeadMarket from "@/components/partner/lead-market";
import { leadMarket } from "@/lib/marketplace/lead-sales";
import { CREDIT_BACK_HOURS, CREDIT_REASONS, PROGRESS } from "@/lib/marketplace/leads-shared";
import { currentAgent } from "@/lib/partners/session";

export const metadata = { title: "Leads" };
export const dynamic = "force-dynamic";

const plain = (row) => JSON.parse(JSON.stringify(row));

/**
 * Custom-trip enquiries YaadiGo sells to agents. Before buying an agent sees
 * the request with no contact details; buying unlocks the traveller's name,
 * phone and email. A bad lead reported within the window gets its credits back.
 */
export default async function PartnerLeads() {
  const agent = await currentAgent();
  const market = await leadMarket(agent);

  return (
    <>
      <section className="rounded-[28px] bg-night p-5 text-night-text">
        <h1 className="font-grotesk text-[26px] font-extrabold leading-tight">Leads</h1>
        <p className="mt-1 text-[13.5px] text-night-mute">Travellers who want a trip made for them. Buy one with credits to call them.</p>
        <div className="mt-4 flex items-end justify-between gap-3">
          <div>
            <p className="text-[11.5px] text-night-mute">Your credits</p>
            <p className="font-grotesk text-[28px] font-bold tabular-nums">{market.balance}</p>
          </div>
          <p className="max-w-[60%] text-right text-[12px] leading-snug text-night-mute">
            To add credits, ask the YaadiGo team. Wrong number or already booked? Report it within {CREDIT_BACK_HOURS} hours for your
            credits back.
          </p>
        </div>
      </section>

      {agent.status !== "approved" ? (
        <div className="mt-6">
          <EmptyState title="Leads open once you're approved">We’ll let you know as soon as your account is checked.</EmptyState>
        </div>
      ) : (
        <LeadMarket
          forSale={plain(market.forSale)}
          bought={plain(market.bought)}
          progress={PROGRESS}
          creditReasons={CREDIT_REASONS}
        />
      )}
    </>
  );
}
