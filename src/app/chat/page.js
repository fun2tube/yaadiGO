import SiteNav from "@/components/site-nav";
import TripChat from "@/components/site/trip-chat";
import { getTrips, getDestinations } from "@/lib/cms/catalogue";
import { slimTrip, slimDestination } from "@/lib/site/slim-trips";
import { withShareCard } from "@/lib/seo/page-meta";

export const metadata = withShareCard({
  title: "Ask Yaadi: find a group trip or plan your own",
  description:
    "Tell Yaadi where, when and your budget. Get live YaadiGo group departures back in seconds, or have a local expert plan a trip around you.",
  alternates: { canonical: "/chat" },
});

/**
 * The chat on its own, full screen on a phone, opened from the middle tab.
 * `?q=` starts it with a message, so a reel or an ad can link straight to
 * "goa under 15k" and land on the answer.
 */
export default async function ChatPage({ searchParams }) {
  const { q } = await searchParams;
  const [groupTours, destinations] = await Promise.all([getTrips(), getDestinations()]);
  const trips = groupTours.map(slimTrip).filter((t) => t.departures.length);

  return (
    <>
      <SiteNav />
      <main className="flex h-[100dvh] flex-col bg-[#f7f5ef] px-2 pb-2 pt-[4.5rem] sm:px-6 sm:pb-6">
        <div className="mx-auto flex min-h-0 w-full max-w-2xl flex-1 flex-col">
          <h1 className="sr-only">Ask Yaadi: find a group trip or plan your own</h1>
          <TripChat
            trips={trips}
            destinations={destinations.map(slimDestination)}
            variant="page"
            initialQuery={typeof q === "string" ? q.slice(0, 200) : ""}
          />
        </div>
      </main>
    </>
  );
}
