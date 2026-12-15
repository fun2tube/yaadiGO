import { redirect } from "next/navigation";
import PartnerTabBar from "@/components/partner/tab-bar";
import { assignmentsForAgent, kycProgress, listDocuments } from "@/lib/partners/agents";
import { currentAgent } from "@/lib/partners/session";

export const dynamic = "force-dynamic";

export default async function PartnerAppLayout({ children }) {
  const agent = await currentAgent();
  if (!agent) redirect("/partner/login");

  const [docs, assignments] = await Promise.all([listDocuments(agent.id), assignmentsForAgent(agent.id)]);
  const kyc = kycProgress(docs);
  const badges = {
    "/partner/trips": assignments.some((a) => a.status === "pending"),
    "/partner/papers": Object.values(kyc.byKind).includes("rejected") || kyc.uploaded < kyc.required,
  };

  return (
    <div className="mx-auto flex max-w-6xl lg:px-8">
      <PartnerTabBar badges={badges} />
      <main className="rise-in min-w-0 flex-1 px-4 pb-32 pt-5 sm:px-6 lg:max-w-3xl lg:px-0 lg:pb-16 lg:pt-10">{children}</main>
    </div>
  );
}
