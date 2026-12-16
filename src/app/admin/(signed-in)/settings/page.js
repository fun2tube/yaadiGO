import { redirect } from "next/navigation";
import SiteSettingsForm from "@/components/cms/site-settings-form";
import { currentUser } from "@/lib/cms/auth";
import { getTrips } from "@/lib/cms/catalogue";
import { getSiteSettings } from "@/lib/cms/site-settings";
import { userCan } from "@/lib/crm/schema";

export const metadata = { title: "Site settings" };
export const dynamic = "force-dynamic";

/** Business details, socials, Google and Meta IDs, reels, ticker and partner logos. */
export default async function SiteSettingsPage() {
  const user = await currentUser();
  if (!userCan(user, "content.read") && !userCan(user, "content.write")) redirect("/admin");
  const [settings, trips] = await Promise.all([getSiteSettings(), getTrips()]);

  return (
    <div className="mx-auto max-w-[820px]">
      <header className="mb-6">
        <h1 className="font-display text-[22px] font-bold text-paper-text lg:text-[26px]">Site settings</h1>
        <p className="mt-1 max-w-[62ch] text-[13.5px] text-paper-text-muted">
          What the website shows about YaadiGo and how Google, Instagram and Meta connect to it. Anything left empty
          stays off the site.
        </p>
      </header>
      <SiteSettingsForm
        initial={JSON.parse(JSON.stringify(settings))}
        trips={trips.map((t) => ({ slug: t.slug, title: t.title }))}
        canWrite={userCan(user, "content.write")}
      />
    </div>
  );
}
