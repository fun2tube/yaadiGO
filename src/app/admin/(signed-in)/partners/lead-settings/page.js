import Link from "next/link";
import { redirect } from "next/navigation";
import LeadSettingsForm from "@/components/partner/admin/lead-settings-form";
import { currentUser } from "@/lib/cms/auth";
import { userCan } from "@/lib/crm/schema";
import { getLeadSettings } from "@/lib/marketplace/lead-settings";

export const metadata = { title: "Lead settings" };
export const dynamic = "force-dynamic";

/** Lead packs and the lead market's rules (docs/lead-market.md). */
export default async function LeadSettingsPage() {
  const user = await currentUser();
  if (!userCan(user, "partners.read")) redirect("/admin");
  const settings = await getLeadSettings();

  return (
    <div className="mx-auto max-w-[720px]">
      <header className="mb-6">
        <Link href="/admin/partners" className="text-[12px] font-medium text-paper-text-faint hover:text-accent">
          Partners
        </Link>
        <h1 className="mt-1 font-display text-[22px] font-bold text-paper-text lg:text-[26px]">Lead settings</h1>
        <p className="mt-1 max-w-[62ch] text-[13.5px] text-paper-text-muted">
          Agents buy leads in packs and spend credits on checked enquiries. A pack with no price can&apos;t be sold yet.
        </p>
      </header>
      <LeadSettingsForm initial={JSON.parse(JSON.stringify(settings))} canWrite={userCan(user, "partners.write")} />
    </div>
  );
}
