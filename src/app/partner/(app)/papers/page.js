import PaperSlot from "@/components/partner/paper-slot";
import { ProgressRing } from "@/components/pulse/ui";
import { KYC_KINDS, kycProgress, listDocuments } from "@/lib/partners/agents";
import { currentAgent } from "@/lib/partners/session";
import { fileSize, shortDate } from "@/lib/partners/view";

export const metadata = { title: "Papers" };

export default async function PartnerPapers() {
  const agent = await currentAgent();
  const docs = await listDocuments(agent.id);
  const kyc = kycProgress(docs);

  const slots = KYC_KINDS.map((kind) => ({
    ...kind,
    state: kyc.byKind[kind.value],
    files: docs
      .filter((d) => d.kind === kind.value)
      .map((d) => ({
        id: d.id,
        fileName: d.fileName,
        size: fileSize(d.sizeBytes),
        uploaded: shortDate(d.createdAt),
        expires: shortDate(d.expiresOn),
        status: d.status,
        reviewNote: d.reviewNote,
      })),
  }));

  return (
    <>
      <section className="flex items-center gap-4 rounded-[28px] bg-night p-5 text-night-text">
        <div className="min-w-0 flex-1">
          <h1 className="font-grotesk text-[26px] font-extrabold leading-tight">Papers</h1>
          <p className="mt-1 text-[13.5px] leading-relaxed text-night-mute">
            Photos or PDFs, up to 5 MB each. Only the YaadiGo team can open them.
          </p>
        </div>
        <ProgressRing value={kyc.verified} max={kyc.required} label={`${kyc.verified}/${kyc.required}`} />
      </section>

      <h2 className="mb-3 mt-7 font-grotesk text-[17px] font-bold">Needed</h2>
      <div className="space-y-2.5">
        {slots
          .filter((s) => s.required)
          .map((slot) => (
            <PaperSlot key={slot.value} slot={slot} locked={agent.status === "removed"} />
          ))}
      </div>

      <h2 className="mb-3 mt-7 font-grotesk text-[17px] font-bold">Good to have</h2>
      <div className="space-y-2.5">
        {slots
          .filter((s) => !s.required)
          .map((slot) => (
            <PaperSlot key={slot.value} slot={slot} locked={agent.status === "removed"} />
          ))}
      </div>
    </>
  );
}
