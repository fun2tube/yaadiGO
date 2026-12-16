import SiteNav from "@/components/site-nav";
import SiteFooter from "@/components/site-footer";
import SavedList from "@/components/site/saved-list";
import { getTrips } from "@/lib/cms/catalogue";
import { slimTrip } from "@/lib/site/slim-trips";

export const metadata = {
  title: "Saved trips",
  robots: { index: false },
  alternates: { canonical: "/saved" },
};

export default async function SavedPage() {
  const trips = (await getTrips()).map(slimTrip);
  return (
    <>
      <SiteNav />
      <main className="min-h-[70vh] bg-[#f7f5ef] px-4 pb-16 pt-24 sm:px-6 sm:pt-28">
        <div className="mx-auto max-w-6xl">
          <h1 className="font-display text-[40px] font-extrabold leading-tight text-[#00390a]">Saved trips</h1>
          <p className="mt-1 mb-5 text-[15px] text-[#4d5a51]">Kept on this phone. Share the list with your squad from any trip page.</p>
          <SavedList trips={trips} />
        </div>
      </main>
      <SiteFooter />
    </>
  );
}
