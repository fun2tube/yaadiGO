import ConnectSystems from "@/components/partner/connect-systems";
import SignOutButton from "@/components/partner/sign-out-button";
import { databaseConfigured } from "@/db";
import { listApiKeys, webhookFor, webhooksConfigured } from "@/lib/partners/techyaadi";
import { Avatar, Badge, Card } from "@/components/pulse/ui";
import { GST_STATUSES, formatPercent } from "@/lib/partners/agents";
import { currentAgent } from "@/lib/partners/session";
import { shortDate, statusMeta } from "@/lib/partners/view";

const gstLabel = (status) => GST_STATUSES.find((s) => s.value === status)?.label ?? null;

export const metadata = { title: "Profile" };

function Row({ label, children }) {
  if (!children) return null;
  return (
    <div className="flex items-baseline justify-between gap-4 border-b border-haze py-3 last:border-0">
      <dt className="shrink-0 text-[13px] text-graphite-mute">{label}</dt>
      <dd className="min-w-0 break-words text-right text-[14px] font-medium">{children}</dd>
    </div>
  );
}

export default async function PartnerProfile() {
  const agent = await currentAgent();
  const status = statusMeta(agent.status);
  const approved = agent.status === "approved";
  const [keys, webhook] = approved && databaseConfigured() ? await Promise.all([listApiKeys(agent.id), webhookFor(agent.id)]) : [[], null];

  return (
    <>
      <header className="flex flex-col items-center pt-2 text-center">
        <Avatar name={agent.businessName} size={76} className="rounded-[26px]" />
        <h1 className="mt-4 font-grotesk text-[24px] font-extrabold leading-tight">{agent.businessName}</h1>
        <p className="mt-1 text-[14px] text-graphite-mute">{agent.contactName}</p>
        <div className="mt-3 flex gap-1.5">
          <Badge tone={status.tone}>{status.label}</Badge>
          <Badge tone="info">{formatPercent(agent.commissionBps)} commission</Badge>
        </div>
      </header>

      <Card className="mt-6 py-2">
        <dl>
          <Row label="Email">{agent.email}</Row>
          <Row label="Mobile">{agent.phone}</Row>
          <Row label="City">{agent.city}</Row>
          <Row label="Regions">{agent.regions?.length ? agent.regions.join(", ") : null}</Row>
          <Row label="In business">{agent.yearsInBusiness != null ? `${agent.yearsInBusiness} years` : null}</Row>
          <Row label="Website">{agent.website}</Row>
          <Row label="GST">{agent.gstin ?? gstLabel(agent.gstStatus)}</Row>
          <Row label="Partner since">{shortDate(agent.approvedAt ?? agent.createdAt)}</Row>
        </dl>
      </Card>

      {agent.about ? (
        <Card className="mt-3">
          <p className="text-[12px] font-semibold uppercase tracking-[0.1em] text-graphite-faint">About</p>
          <p className="mt-1.5 whitespace-pre-line text-[14px] leading-relaxed">{agent.about}</p>
        </Card>
      ) : null}

      <ConnectSystems
        interestedAt={agent.techyaadiInterestAt ? new Date(agent.techyaadiInterestAt).toISOString() : null}
        approved={approved}
        keys={JSON.parse(JSON.stringify(keys))}
        webhook={webhook ? JSON.parse(JSON.stringify(webhook)) : null}
        webhooksOn={webhooksConfigured()}
      />

      <p className="mt-4 px-1 text-[12.5px] leading-relaxed text-graphite-faint">
        To change these details or your commission, message the YaadiGo partner team.
      </p>
      <SignOutButton />
    </>
  );
}
