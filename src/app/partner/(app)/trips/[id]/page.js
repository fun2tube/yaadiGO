import Link from "next/link";
import { notFound } from "next/navigation";
import AcceptAgreement from "@/components/partner/accept-agreement";
import DepartureManager from "@/components/partner/departure-manager";
import { CheckIcon, ChevronIcon } from "@/components/icons";
import { Badge, Card } from "@/components/pulse/ui";
import { AGREEMENT_VERSION, agreementTerms, assignmentsForAgent, formatCommission } from "@/lib/partners/agents";
import { currentAgent } from "@/lib/partners/session";
import { partnerDepartures } from "@/lib/partners/offers";
import { shortDate } from "@/lib/partners/view";

export const metadata = { title: "Trip" };

export default async function PartnerTrip({ params }) {
  const { id } = await params;
  const agent = await currentAgent();
  const all = await assignmentsForAgent(agent.id, { includeEnded: true });
  const a = all.find((row) => row.id === id);
  if (!a) notFound();

  const terms = agreementTerms({ tripTitle: a.tripTitle ?? a.tripSlug, role: a.role, commissionBps: a.commissionBps, commissionFixed: a.commissionFixed });
  const pending = a.status === "pending" && !a.endedAt;
  const live = a.status === "active" && !a.endedAt;
  const sales = live ? await partnerDepartures(agent.id, a.id).catch(() => null) : null;
  const canEdit = live && a.role === "main" && agent.status === "approved";

  return (
    <>
      <Link href="/partner/trips" className="tap inline-flex items-center gap-1 text-[13px] font-semibold text-graphite-mute">
        <ChevronIcon size={15} className="rotate-180" />
        Trips
      </Link>

      <header className="mt-3 border-b border-paper-line pb-5">
        <div className="flex flex-wrap gap-1.5">
          {a.endedAt ? (
            <Badge>Ended</Badge>
          ) : (
            <Badge tone={a.status === "active" ? "good" : "warn"}>{a.status === "active" ? "Live" : "To accept"}</Badge>
          )}
          <Badge>{a.role === "main" ? "Main agent" : "Backup agent"}</Badge>
        </div>
        <h1 className="mt-2.5 font-display text-[22px] font-bold leading-tight text-paper-text sm:text-[26px]">{a.tripTitle ?? a.tripSlug}</h1>
        {a.tripDestination && <p className="mt-0.5 text-[13px] text-paper-text-muted">{a.tripDestination}</p>}
        <dl className="mt-4 flex gap-8">
          <div>
            <dt className="text-[11.5px] text-paper-text-faint">Commission</dt>
            <dd className="text-[17px] font-semibold text-paper-text">{formatCommission(a)}</dd>
          </div>
          <div>
            <dt className="text-[11.5px] text-paper-text-faint">Assigned till</dt>
            <dd className="text-[17px] font-semibold text-paper-text">{a.endsOn ? shortDate(a.endsOn) : "Open"}</dd>
          </div>
        </dl>
      </header>

      {sales && (
        <DepartureManager
          assignmentId={a.id}
          departures={sales.departures}
          newDates={sales.newDates}
          commissionBps={a.commissionBps}
          commissionFixed={a.commissionFixed}
          canEdit={canEdit}
        />
      )}

      {a.note ? (
        <Card className="mt-3">
          <p className="text-[12px] font-semibold uppercase tracking-[0.1em] text-graphite-faint">Note from YaadiGo</p>
          <p className="mt-1.5 text-[14.5px] leading-relaxed">{a.note}</p>
        </Card>
      ) : null}

      <Card className="mt-6">
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-[15px] font-semibold">Trip agreement</h2>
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
