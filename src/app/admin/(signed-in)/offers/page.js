import { redirect } from "next/navigation";
import OffersManager from "@/components/cms/offers-manager";
import { currentUser } from "@/lib/cms/auth";
import { getTrips } from "@/lib/cms/catalogue";
import { getDeals, getPromos, listCoupons, usesOf } from "@/lib/offers";
import { userCan } from "@/lib/crm/schema";

export const metadata = { title: "Offers" };
export const dynamic = "force-dynamic";

/** Coupon codes and homepage promos. Nothing runs until it is added and switched on here. */
export default async function OffersPage() {
  const user = await currentUser();
  if (!userCan(user, "content.read") && !userCan(user, "content.write")) redirect("/admin");
  const [all, promos, trips, deals] = await Promise.all([listCoupons(), getPromos(), getTrips(), getDeals()]);
  // Invite codes are made one per paid booking; they're counted, not listed.
  const coupons = all.filter((c) => c.kind !== "referral");
  const invites = all.filter((c) => c.kind === "referral");
  const invitesUsed = (await Promise.all(invites.map((c) => usesOf(c.code)))).reduce((n, u) => n + u.total, 0);
  const uses = Object.fromEntries(await Promise.all(coupons.map(async (c) => [c.code, (await usesOf(c.code)).total])));

  return (
    <div className="mx-auto max-w-[860px]">
      <header className="mb-6">
        <h1 className="font-display text-[22px] font-bold text-paper-text lg:text-[26px]">Offers</h1>
        <p className="mt-1 max-w-[64ch] text-[13.5px] text-paper-text-muted">
          Codes travellers type when they book, and banners on the home page. A discount comes out of YaadiGo&apos;s
          own fee on that booking and is never more than it, so the agent is always paid in full.
        </p>
      </header>
      <OffersManager
        initialCoupons={JSON.parse(JSON.stringify(coupons))}
        initialPromos={JSON.parse(JSON.stringify(promos))}
        initialDeals={deals}
        invites={{ made: invites.length, used: invitesUsed }}
        uses={uses}
        trips={trips.map((t) => ({ slug: t.slug, title: t.title }))}
        canWrite={userCan(user, "content.write")}
      />
    </div>
  );
}
