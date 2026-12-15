import Link from "next/link";
import { notFound } from "next/navigation";
import AcceptAgreement from "@/components/partner/accept-agreement";
import { CheckIcon, ChevronIcon } from "@/components/icons";
import { Badge, Card, Stat } from "@/components/pulse/ui";
import { AGREEMENT_VERSION, agreementTerms, assignmentsForAgent, formatPercent } from "@/lib/partners/agents";
import { currentAgent } from "@/lib/partners/session";
import { shortDate } from "@/lib/partners/view";

export const metadata = { title: "Trip" };

export default async function PartnerTrip({ params }) {
  const { id } = await params;
  const agent = await currentAgent();
  const all = await assignmentsForAgent(agent.id, { includeEnded: true });
  const a = all.find((row) => row.id === id);
  if (!a) notFound();

  const terms = agreementTerms({ tripTitle: a.tripTitle ?? a.tripSlug, role: a.role, commissionBps: a.commissionBps });
  const pending = a.status === "pending" && !a.endedAt;

  return (
    <>
      <Link href="/partner/trips" className="tap inline-flex items-center gap-1 text-[13px] font-semibold text-graphite-mute">
        <ChevronIcon size={15} className="rotate-180" />
        Trips
      </Link>

      <header className="mt-3 rounded-[28px] bg-night p-5 text-night-text sm:p-6">
        <div className="flex flex-wrap gap-1.5">
          {a.endedAt ? (
            <Badge>Ended</Badge>
          ) : (
            <Badge tone={a.status === "active" ? "good" : "warn"}>{a.status === "active" ? "Live" : "To accept"}</Badge>
          )}
          <Badge tone="night">{a.role === "main" ? "Main agent" : "Backup agent"}</Badge>
        </div>
        <h1 className="mt-3 font-grotesk text-[26px] font-extrabold leading-[1.1] sm:text-[30px]">{a.tripTitle ?? a.tripSlug}</h1>
        <p className="mt-1 text-[14px] text-night-mute">{a.tripDestination}</p>
        <div className="mt-5 grid grid-cols-2 gap-3">
          <Stat tone="dark" label="Commission" value={formatPercent(a.commissionBps)} hint="of each seat YaadiGo sells" />
          <Stat
            tone="dark"
            label="Assigned till"
            value={a.endsOn ? shortDate(a.endsOn) : "Open"}
            hint={a.startsOn ? `from ${shortDate(a.startsOn)}` : a.endsOn ? null : "no end date"}
          />
        </div>
      </header>

      {a.note ? (
        <Card className="mt-3">
          <p className="text-[12px] font-semibold uppercase tracking-[0.1em] text-graphite-faint">Note from YaadiGo</p>
          <p className="mt-1.5 text-[14.5px] leading-relaxed">{a.note}</p>
        </Card>
      ) : null}

      <Card className="mt-3">
        <div className="flex items-center justify-between gap-3">
          <h2 className="font-grotesk text-[18px] font-bold">Trip agreement</h2>
          <span className="text-[12px] text-graphite-faint">Version {a.agreementVersion ?? AGREEMENT_VERSION}</span>
        </div>
        <ul className="mt-4 space-y-3">
          {terms.map((term) => (
            <li key={term} className="flex gap-3 text-[14px] leading-relaxed">
              <span className="mt-0.5 grid size-5 shrink-0 place-items-center rounded-full bg-lime-soft text-lime-ink">
                <CheckIcon size={12} />
              </span>
              {term}
            </li>
          ))}
        </ul>

        {a.agreementAcceptedAt ? (
          <p className="mt-5 rounded-2xl bg-lime-soft px-4 py-3 text-[13.5px] font-medium text-lime-ink">
            Accepted by {a.agreementAcceptedByName} on {shortDate(a.agreementAcceptedAt)}.
          </p>
        ) : pending ? (
          agent.status === "approved" ? (
            <AcceptAgreement assignmentId={a.id} defaultName={agent.contactName} />
          ) : (
            <p className="mt-5 rounded-2xl bg-sun-soft px-4 py-3 text-[13.5px] font-medium text-sun">
              You can accept once your account is approved.
            </p>
          )
        ) : null}
      </Card>

      {a.endedAt ? (
        <p className="mt-4 text-center text-[13px] text-graphite-mute">
          Ended {shortDate(a.endedAt)}
          {a.endedReason ? `: ${a.endedReason}` : ""}
        </p>
      ) : null}
    </>
  );
}
