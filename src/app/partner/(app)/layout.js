import { redirect } from "next/navigation";
import Link from "next/link";
import PartnerTabBar from "@/components/partner/tab-bar";
import NotificationBell from "@/components/cms/notification-bell";
import InstallApp from "@/components/install-app";
import AlertsPrompt from "@/components/cms/alerts-prompt";
import { partnerInbox } from "@/lib/partners/inbox";
import { assignmentsForAgent, kycProgress, listDocuments } from "@/lib/partners/agents";
import { currentAgent } from "@/lib/partners/session";

export const dynamic = "force-dynamic";

export default async function PartnerAppLayout({ children }) {
  const agent = await currentAgent();
  if (!agent) redirect("/partner/login");

  const [docs, assignments, inbox] = await Promise.all([
    listDocuments(agent.id),
    assignmentsForAgent(agent.id),
    partnerInbox(agent.id, { limit: 1 }).catch(() => ({ unread: 0 })),
  ]);
  const kyc = kycProgress(docs);
  const badges = {
    "/partner/trips": assignments.some((a) => a.status === "pending"),
    "/partner/papers": Object.values(kyc.byKind).includes("rejected") || kyc.uploaded < kyc.required,
  };

  return (
    <div className="mx-auto flex max-w-6xl lg:px-8">
      <AlertsPrompt api="/api/partner/push" what="new leads, bookings, approvals and payouts" app="YaadiGo Partner" />
      <PartnerTabBar badges={badges} />
      <div className="min-w-0 flex-1 lg:max-w-3xl">
        {/* The bell lives here on every screen size; the logo only on phones,
            where the rail with its logo is hidden. */}
        <header className="pt-safe sticky top-0 z-30 flex items-center justify-between bg-mist/90 px-4 py-2 backdrop-blur sm:px-6 lg:static lg:bg-transparent lg:px-0 lg:pt-8 lg:backdrop-blur-none">
          <Link href="/partner" className="flex items-baseline gap-2 lg:invisible">
            <span className="font-grotesk text-[20px] font-extrabold">yaadigo</span>
            <span className="rounded-md bg-lime px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-night">partner</span>
          </Link>
          <div className="flex items-center gap-2">
          <InstallApp />
          <NotificationBell
            initialUnread={inbox.unread}
            api="/api/partner/notifications"
            alerts={{ api: "/api/partner/push", what: "new leads, bookings, approvals and payouts", app: "YaadiGo Partner" }}
            emptyText="Nothing new. Leads, bookings and payouts will show up here."
          />
          </div>
        </header>
        <main className="rise-in px-4 pb-32 pt-2 sm:px-6 lg:px-0 lg:pb-16 lg:pt-2">{children}</main>
      </div>
    </div>
  );
}
