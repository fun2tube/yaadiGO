import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import DocumentReview from "@/components/partner/admin/document-review";
import EndAssignment from "@/components/partner/admin/end-assignment";
import LeadCredits from "@/components/partner/admin/lead-credits";
import { walletBalance, walletEntries } from "@/lib/marketplace/lead-sales";
import { getLeadSettings } from "@/lib/marketplace/lead-settings";
import PartnerStanding from "@/components/partner/admin/partner-standing";
import { ChevronIcon } from "@/components/icons";
import { Avatar, Badge, Card, ProgressRing, SectionTitle } from "@/components/pulse/ui";
import { currentUser } from "@/lib/cms/auth";
import { userCan } from "@/lib/crm/schema";
import {
  agentActivityLog,
  assignmentsForAgent,
  formatCommission,
  formatPercent,
  getAgent,
  KYC_KINDS,
  kycProgress,
  listDocuments,
} from "@/lib/partners/agents";
import { DOC_LABEL, DOC_TONE, fileSize, shortDate, statusMeta } from "@/lib/partners/view";
import { GST_STATUSES, checkGstin } from "@/lib/partners/agents-shared";

/**
 * GST at the top of the papers: the number, and the PAN inside it, so the
 * person checking can hold it against the PAN card and the GST certificate
 * below in one look.
 */
function GstCard({ agent, hasCertificate }) {
  const status = GST_STATUSES.find((s) => s.value === agent.gstStatus) ?? GST_STATUSES[2];
  const parsed = agent.gstin ? checkGstin(agent.gstin) : null;
  return (
    <Card className="p-4">
      <div className="flex items-center justify-between gap-3">
        <p className="font-semibold text-graphite">GST</p>
        <Badge tone={status.tone}>{status.label}</Badge>
      </div>
      {parsed?.gstin ? (
        <dl className="mt-2.5 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-[13px]">
          <dt className="text-graphite-faint">GSTIN</dt>
          <dd className="font-mono tracking-wide text-graphite">{parsed.gstin}</dd>
          <dt className="text-graphite-faint">PAN in it</dt>
          <dd className="font-mono tracking-wide text-graphite">{parsed.pan}</dd>
          <dt className="text-graphite-faint">State code</dt>
          <dd className="font-mono text-graphite">{parsed.stateCode}</dd>
        </dl>
      ) : null}
      <p className="mt-2 text-[12.5px] leading-snug text-graphite-mute">
        {agent.gstStatus === "registered"
          ? hasCertificate
            ? "Check the PAN above matches their PAN card and GST certificate."
            : "No GST certificate uploaded yet to check this against."
          : agent.gstStatus === "below_threshold"
            ? "They say their turnover is under the GST threshold."
            : "Needed, or their word that they are under the threshold, before the first payout."}
      </p>
    </Card>
  );
}

export const metadata = { title: "Partner" };
export const dynamic = "force-dynamic";

const ACTIVITY = {
  applied: "Applied",
  "document.uploaded": "Uploaded a paper",
  "document.verified": "Paper checked",
  "document.rejected": "Paper rejected",
  approved: "Approved",
  reinstated: "Reinstated",
  suspended: "Suspended",
  removed: "Removed",
  "commission.changed": "Commission changed",
  "assigned.main": "Given a trip as main agent",
  "assigned.backup": "Given a trip as backup",
  "ended.main": "Main agent role ended",
  "ended.backup": "Backup role ended",
  "agreement.accepted": "Accepted the trip agreement",
  "departure.proposed": "Sent a departure for review",
  "departure.approved": "Departure approved",
  "departure.returned": "Departure sent back",
  "departure.withdrawn": "Withdrew a departure change",
  "booking.new": "Booking paid online",
  "payout.recorded": "Payout recorded",
  "payout.reversed": "Payout reversed",
  "lead.bought": "Bought a lead",
  "lead.credited": "Got credits back for a lead",
  "techyaadi.interest": "Asked about a TechYaadi website and CRM",
  "apikey.created": "Made an API key",
};

/** Indian mobiles are stored as typed; wa.me wants country code and digits only. */
function whatsappNumber(phone) {
  const digits = String(phone ?? "").replace(/\D/g, "");
  return digits.length === 10 ? `91${digits}` : digits;
}

export default async function PartnerPage({ params }) {
  const user = await currentUser();
  if (!userCan(user, "partners.read")) redirect("/admin");
  const { id } = await params;
  const agent = await getAgent(id);
  if (!agent) notFound();

  const [docs, assignments, activity, credits, creditEntries] = await Promise.all([
    listDocuments(agent.id),
    assignmentsForAgent(agent.id, { includeEnded: true }),
    agentActivityLog(agent.id, { limit: 30 }),
    walletBalance(agent.id),
    walletEntries(agent.id, { limit: 8 }),
  ]);
  const kyc = kycProgress(docs);
  const canWrite = userCan(user, "partners.write");
  const status = statusMeta(agent.status);
  const live = assignments.filter((a) => !a.endedAt);

  return (
    <>
      <Link href="/admin/partners" className="tap inline-flex items-center gap-1 text-[13px] font-semibold text-graphite-mute">
        <ChevronIcon size={15} className="rotate-180" />
        Partners
      </Link>

      <header className="mt-3 rounded-[28px] bg-night p-5 text-night-text sm:p-6">
        <div className="flex items-start justify-between gap-4">
          <Avatar name={agent.businessName} size={56} />
          <ProgressRing value={kyc.verified} max={kyc.required} size={56} stroke={6} />
        </div>
        <div className="mt-4 flex flex-wrap items-center gap-2">
          <h1 className="font-grotesk text-[25px] font-extrabold leading-tight sm:text-[30px]">{agent.businessName}</h1>
          <Badge tone={status.tone}>{status.label}</Badge>
          {agent.techyaadiInterestAt ? <Badge tone="info">Wants TechYaadi</Badge> : null}
        </div>
        <p className="mt-1 text-[13.5px] text-night-mute">
          {[agent.contactName, agent.city, agent.regions?.join(", "), agent.yearsInBusiness != null ? `${agent.yearsInBusiness} yrs in business` : null]
            .filter(Boolean)
            .join(" · ")}
        </p>
        <div className="mt-4 grid grid-cols-3 gap-2">
          <a href={`tel:${agent.phone}`} className="tap rounded-2xl bg-night-raised px-3 py-2.5 text-center text-[13px] font-semibold ring-1 ring-night-line">
            Call
          </a>
          <a
            href={`https://wa.me/${whatsappNumber(agent.phone)}`}
            target="_blank"
            rel="noopener"
            className="tap rounded-2xl bg-night-raised px-3 py-2.5 text-center text-[13px] font-semibold ring-1 ring-night-line"
          >
            WhatsApp
          </a>
          <a href={`mailto:${agent.email}`} className="tap rounded-2xl bg-night-raised px-3 py-2.5 text-center text-[13px] font-semibold ring-1 ring-night-line">
            Email
          </a>
        </div>
        {agent.statusNote ? <p className="mt-3 rounded-2xl bg-night-raised px-4 py-3 text-[13px] text-night-text">{agent.statusNote}</p> : null}
      </header>

      {canWrite && agent.status !== "removed" ? (
        <PartnerStanding agent={{ id: agent.id, status: agent.status, commissionBps: agent.commissionBps, liveTrips: live.length }} kycComplete={kyc.complete} />
      ) : null}

      <div className="lg:grid lg:grid-cols-[1.25fr_1fr] lg:gap-5">
        <div className="mt-7">
          <SectionTitle>Papers</SectionTitle>
          <div className="space-y-2">
            <GstCard agent={agent} hasCertificate={docs.some((d) => d.kind === "gst")} />
            {KYC_KINDS.map((kind) => {
              const mine = docs.filter((d) => d.kind === kind.value);
              const state = kyc.byKind[kind.value];
              if (!kind.required && mine.length === 0) return null;
              return (
                <Card key={kind.value} className="p-4">
                  <div className="flex items-center justify-between gap-3">
                    <p className="font-semibold text-graphite">
                      {kind.label}
                      {kind.required ? null : <span className="ml-1.5 text-[12px] font-normal text-graphite-faint">optional</span>}
                    </p>
                    <Badge tone={DOC_TONE[state]}>{DOC_LABEL[state]}</Badge>
                  </div>
                  {mine.length ? (
                    <ul className="mt-2.5 space-y-2">
                      {mine.map((doc) => (
                        <li key={doc.id} className="rounded-2xl bg-mist px-3.5 py-2.5">
                          <div className="flex items-center gap-3">
                            <a
                              href={`/api/admin/partners/documents/${doc.id}`}
                              target="_blank"
                              rel="noopener"
                              className="min-w-0 flex-1 truncate text-[13.5px] font-medium text-iris underline-offset-2 hover:underline"
                            >
                              {doc.fileName}
                            </a>
                            <span className="shrink-0 text-[12px] text-graphite-faint">{fileSize(doc.sizeBytes)}</span>
                          </div>
                          <p className="mt-0.5 text-[12px] text-graphite-faint">
                            Sent {shortDate(doc.createdAt)}
                            {doc.expiresOn ? ` · expires ${shortDate(doc.expiresOn)}` : ""}
                            {doc.reviewedByName ? ` · ${doc.status === "verified" ? "checked" : "rejected"} by ${doc.reviewedByName}` : ""}
                          </p>
                          {doc.reviewNote ? <p className="mt-1 text-[12.5px] text-flare">{doc.reviewNote}</p> : null}
                          {canWrite && doc.status === "pending" ? <DocumentReview documentId={doc.id} /> : null}
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="mt-1 text-[12.5px] text-graphite-faint">{kind.hint}</p>
                  )}
                </Card>
              );
            })}
          </div>
        </div>

        <div className="mt-7">
          <SectionTitle
            action={
              canWrite && agent.status === "approved" ? (
                <Link href="/admin/partners/assign" className="text-[13px] font-semibold text-iris">
                  Give a trip
                </Link>
              ) : null
            }
          >
            Trips
          </SectionTitle>
          {assignments.length === 0 ? (
            <p className="rounded-3xl border border-dashed border-haze-strong px-4 py-6 text-center text-[13px] text-graphite-mute">
              No trips given yet.
            </p>
          ) : (
            <ul className="space-y-2">
              {assignments.map((a) => (
                <li key={a.id} className={`rounded-3xl bg-mist-card p-4 ring-1 ring-haze ${a.endedAt ? "opacity-60" : ""}`}>
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="truncate font-semibold text-graphite">{a.tripTitle ?? a.tripSlug}</p>
                      <p className="text-[12.5px] text-graphite-mute">
                        {a.role === "main" ? "Main" : "Backup"} · {formatCommission(a)}
                        {a.endedAt ? ` · ended ${shortDate(a.endedAt)}` : ""}
                      </p>
                    </div>
                    {a.endedAt ? null : (
                      <Badge tone={a.status === "active" ? "good" : "warn"}>{a.status === "active" ? "Live" : "Not accepted"}</Badge>
                    )}
                  </div>
                  {canWrite && !a.endedAt ? <EndAssignment assignmentId={a.id} /> : null}
                </li>
              ))}
            </ul>
          )}

          <SectionTitle>Leads</SectionTitle>
          <LeadCredits
            agentId={agent.id}
            balance={credits}
            entries={JSON.parse(JSON.stringify(creditEntries))}
            packs={(await getLeadSettings()).packs}
            canWrite={canWrite && agent.status !== "removed"}
          />

          {agent.about ? (
            <>
              <SectionTitle>About</SectionTitle>
              <Card className="p-4">
                <p className="whitespace-pre-line text-[13.5px] leading-relaxed text-graphite">{agent.about}</p>
                {agent.website ? <p className="mt-2 truncate text-[13px] text-graphite-mute">{agent.website}</p> : null}
              </Card>
            </>
          ) : null}

          <SectionTitle>Activity</SectionTitle>
          <ol className="space-y-0">
            {activity.map((entry) => (
              <li key={entry.id} className="flex gap-3 border-l-2 border-haze-strong pb-3 pl-3.5">
                <div className="min-w-0">
                  <p className="text-[13px] font-semibold text-graphite">
                    {ACTIVITY[entry.type] ?? entry.type}
                    {entry.tripSlug ? <span className="font-normal text-graphite-mute"> · {entry.tripSlug}</span> : null}
                  </p>
                  <p className="text-[12px] text-graphite-faint">
                    {shortDate(entry.at)}
                    {entry.actorName ? ` · ${entry.actorName}` : ""}
                    {entry.note ? ` · ${entry.note}` : ""}
                  </p>
                </div>
              </li>
            ))}
          </ol>
        </div>
      </div>
    </>
  );
}
