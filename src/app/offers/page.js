import Link from "next/link";
import SiteNav from "@/components/site-nav";
import SiteFooter from "@/components/site-footer";
import { CouponStub, PromoStrip } from "@/components/site/offers-strip";
import { getTrips } from "@/lib/cms/catalogue";
import { livePromos, siteCoupons } from "@/lib/offers";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Offers and trip codes",
  description: "Current YaadiGo offer codes for group trips. Type the code when you grab your seat and the price drops before you pay.",
  alternates: { canonical: "/offers" },
};

export default async function OffersPage() {
  const [coupons, promos, trips] = await Promise.all([siteCoupons(), livePromos(), getTrips()]);
  const tripNames = new Map(trips.map((t) => [t.slug, t.title]));

  return (
    <>
      <SiteNav />
      <main className="min-h-[70vh] bg-[#f7f5ef] pt-24 sm:pt-28">
        <section className="px-4 pb-6 sm:px-6">
          <div className="mx-auto max-w-6xl">
            <p className="text-[12px] font-bold uppercase tracking-widest text-[#0b6b25]">Offers</p>
            <h1 className="mt-1 font-display text-[40px] font-extrabold leading-tight text-[#00390a] sm:text-[52px]">Codes that cut the price</h1>
            <p className="mt-2 max-w-xl text-[16px] text-[#4d5a51]">Pick a trip, tap “Have an offer code?” at checkout, and the discount comes off before you pay.</p>
          </div>
        </section>
        <PromoStrip promos={promos} />
        <section className="px-4 pb-16 sm:px-6">
          <div className="mx-auto max-w-6xl">
            {coupons.length ? (
              <ul className="grid gap-3 sm:grid-cols-2">
                {coupons.map((c) => (
                  <CouponStub key={c.code} coupon={c} tripNames={tripNames} />
                ))}
              </ul>
            ) : (
              <p className="rounded-[22px] bg-white p-6 text-[15px] text-[#4d5a51] ring-1 ring-[#00390a]/10">
                No open codes right now. New drops land here first.{" "}
                <Link href="/group-tours" className="font-bold text-[#0b6b25] underline">See the trips</Link>
              </p>
            )}
          </div>
        </section>
      </main>
      <SiteFooter />
    </>
  );
}
