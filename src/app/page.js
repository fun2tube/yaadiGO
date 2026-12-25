import NextImage from "next/image";
import Link from "next/link";
import SiteNav from "@/components/site-nav";
import SiteFooter from "@/components/site-footer";
import Reveal from "@/components/reveal";
import Editable from "@/components/cms/editable";
import BuiltPage from "@/components/builder/render";
import TripChat from "@/components/site/trip-chat";
import LeavingSoon from "@/components/site/leaving-soon";
import CustomisedTrips from "@/components/site/customised-trips";
import SocialVideo from "@/components/social-video";
import { getPublishedLayout } from "@/lib/cms/pages";
import { getTrips, getDestinations } from "@/lib/cms/catalogue";
import { siteProof } from "@/lib/proof";
import { WHO_WE_ARE } from "@/lib/site";
import { vibesFor } from "@/lib/site/trip-picks";
import { slimTrip, slimDestination } from "@/lib/site/slim-trips";
import { PromoStrip } from "@/components/site/offers-strip";
import { livePromos } from "@/lib/offers";

// The plan behind this page (Dec 2026, after the owner said the first redesign
// still looked like the old site): the chat is the front door, the departures
// board is the second, and booking feels like grabbing a bus or film ticket.
// Every number on the page comes from the live catalogue.

/**
 * A page built in the admin wins over the one below it.
 *
 * The same rule the override store follows: **nothing published means exactly
 * the site that is in git.** So this file stays the real homepage — reviewable,
 * diffable, and what a new deployment serves — right up until somebody
 * deliberately builds and publishes a replacement, and it comes straight back
 * the moment they revert.
 *
 * `SiteNav` and `SiteFooter` stay outside the built content on purpose: a
 * visitor must never be able to reach a page with no way off it, whatever
 * somebody has or has not dragged onto the canvas.
 */
async function BuiltHome({ layout }) {
  // Live data, fetched once and handed to the blocks through Puck's metadata.
  // A block cannot fetch for itself, and baking trips into the saved layout
  // would freeze seat counts at whatever they were when somebody last pressed
  // Publish — the one number on this site that must never be stale.
  const [trips, { stats }] = await Promise.all([getTrips(), Promise.resolve(siteProof())]);

  return (
    <>
      <Reveal />
      <SiteNav />
      <main>
        <BuiltPage data={layout} metadata={{ trips, stats }} />
      </main>
      <SiteFooter />
    </>
  );
}

export default async function Home() {
  const layout = await getPublishedLayout("/");
  if (layout) return <BuiltHome layout={layout} />;

  const [groupTours, destinations, promos] = await Promise.all([getTrips(), getDestinations(), livePromos().catch(() => [])]);
  const trips = groupTours.map(slimTrip).filter((t) => t.departures.length);
  const dests = destinations.map(slimDestination);
  const vibes = vibesFor(groupTours)
    .filter((v) => v.key !== "all")
    .map(({ key, label, count }) => ({ key, label, count }));
  const seats = trips.reduce((n, t) => n + t.departures.reduce((m, d) => m + d.seatsLeft, 0), 0);
  const dates = trips.reduce((n, t) => n + t.departures.length, 0);
  const advances = trips.map((t) => t.advanceAmount).filter(Number.isFinite);
  const lowestAdvance = advances.length ? Math.min(...advances) : null;
  const photos = trips.filter((t) => t.photo).slice(0, 3);

  const TILE = [
    "bg-[#0b6b25] text-white",
    "bg-[#ffb21f] text-[#00390a]",
    "bg-[#b3160b] text-white",
    "bg-[#00390a] text-[#ffb21f]",
  ];

  return (
    <>
      <Reveal />
      <SiteNav />

      <main className="overflow-x-clip bg-[#f7f5ef]">
        {/* 1 — Chat first. Ask in your own words, get tickets back. */}
        <section className="relative px-4 pb-12 pt-24 sm:px-6 sm:pt-28 lg:pb-20">
          <div aria-hidden="true" className="pointer-events-none absolute -right-24 top-20 h-72 w-72 rounded-full bg-[#ffb21f]/30 blur-3xl" />
          <div aria-hidden="true" className="pointer-events-none absolute -left-24 top-72 h-64 w-64 rounded-full bg-[#0b6b25]/15 blur-3xl" />
          <div className="relative mx-auto grid max-w-6xl items-center gap-8 lg:grid-cols-[1.05fr_1fr] lg:gap-12">
            <div>
              <span className="inline-flex items-center gap-2 rounded-full bg-[#00390a] px-3.5 py-1.5 text-[12px] font-bold uppercase tracking-wide text-[#ffb21f]">
                <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-[#ffb21f]" />
                {dates} dates open · {seats} slots left
              </span>
              <Editable
                id="home.v3.heading"
                as="h1"
                className="mt-4 font-display text-[48px] font-extrabold leading-[0.95] tracking-tight text-[#00390a] sm:text-[72px] lg:text-[84px]"
              >
                Where are we going?
              </Editable>
              <Editable
                id="home.v3.body"
                as="p"
                multiline
                className="mt-4 max-w-md text-[16.5px] leading-relaxed text-[#4d5a51] sm:text-[18px]"
              >
                Group trips on fixed dates, run by local teams YaadiGo has checked. Tell Yaadi what you want and grab a seat in three taps.
              </Editable>

              {photos.length > 0 && (
                <div aria-hidden="true" className="mt-8 hidden h-40 items-end lg:flex">
                  {photos.map((t, i) => (
                    // Decorative stickers, desktop only: lazy, so a phone never fetches them.
                    <NextImage
                      key={t.slug}
                      src={t.photo}
                      alt=""
                      width={112}
                      height={160}
                      sizes="112px"
                      quality={75}
                      loading="lazy"
                      unoptimized={!(t.photo.startsWith("/") || t.photo.startsWith("https://be.yaadigo.com/uploads/"))}
                      className={`h-36 w-28 rounded-[22px] object-cover shadow-xl ring-4 ring-white ${
                        i === 0 ? "-rotate-6" : i === 1 ? "-ml-4 rotate-3 h-40" : "-ml-4 -rotate-2"
                      }`}
                    />
                  ))}
                  <span className="-ml-3 mb-2 rotate-6 rounded-full bg-[#b3160b] px-3 py-1.5 text-[12px] font-extrabold text-white shadow-lg">
                    Seats going fast
                  </span>
                </div>
              )}
            </div>

            <TripChat trips={trips} destinations={dests} variant="hero" />
          </div>
        </section>

        <PromoStrip promos={promos} />

        {/* 2 — The board: dates you can leave on, like show times. */}
        <section id="departures" className="scroll-mt-20 px-4 py-12 sm:px-6 lg:py-16">
          <div className="mx-auto max-w-6xl">
            <p className="text-[12px] font-bold uppercase tracking-widest text-[#0b6b25]">Leaving soon</p>
            <Editable id="home.v3.board" as="h2" className="mt-1 font-display text-[34px] font-extrabold leading-tight text-[#00390a] sm:text-[44px]">
              Pick a date. Any date.
            </Editable>
            <div className="mt-5">
              <LeavingSoon trips={trips} />
            </div>
          </div>
        </section>

        {/* 2b — Customised trips: private, on the traveller's dates, by quote. */}
        <CustomisedTrips packages={destinations} />

        {/* 3 — Vibes: one tap to a list that fits the mood. */}
        <section className="px-4 py-12 sm:px-6 lg:py-16">
          <div className="mx-auto max-w-6xl">
            <Editable id="home.v3.vibes" as="h2" className="font-display text-[34px] font-extrabold leading-tight text-[#00390a] sm:text-[44px]">
              What&apos;s the vibe?
            </Editable>
            <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
              {vibes.map((v, i) => (
                <Link
                  key={v.key}
                  href={`/group-tours?vibe=${v.key}`}
                  className={`group flex aspect-[5/4] flex-col justify-between rounded-[26px] p-4 transition-transform hover:-rotate-1 active:scale-95 ${TILE[i % TILE.length]}`}
                >
                  <span className="self-end rounded-full bg-white/20 px-2.5 py-1 text-[12px] font-bold">{v.count} trips</span>
                  <span className="font-display text-[22px] font-extrabold leading-tight sm:text-[26px]">
                    {v.label} <span className="inline-block transition-transform group-hover:translate-x-1">→</span>
                  </span>
                </Link>
              ))}
            </div>
          </div>
        </section>

        {/* Reels picked in Site settings; the section is absent until there are some. */}
        <SocialVideo heading="On the road with YaadiGo" limit={8} />

        {/* 4 — How booking works, as three ticket stubs. */}
        <section className="px-4 py-12 sm:px-6 lg:py-16">
          <div className="mx-auto max-w-6xl">
            <Editable id="home.v3.how" as="h2" className="font-display text-[34px] font-extrabold leading-tight text-[#00390a] sm:text-[44px]">
              Booked in three taps
            </Editable>
            <ol className="mt-5 grid gap-3 sm:grid-cols-3">
              {[
                ["Pick a date", "Every date shows its price and how many seats are left, live."],
                ["Tap your seats", "One seat for you, more for your crew. The price updates as you tap."],
                [
                  lowestAdvance ? `Lock it from ₹${lowestAdvance.toLocaleString("en-IN")}` : "Lock it in",
                  "Pay a small booking amount now and the rest before you go.",
                ],
              ].map(([title, body], i) => (
                <li key={title} className="relative flex overflow-hidden rounded-[22px] bg-white ring-1 ring-[#00390a]/8">
                  <span className="flex w-16 flex-shrink-0 items-center justify-center bg-[#ffb21f] font-display text-[30px] font-extrabold text-[#00390a]">
                    {i + 1}
                  </span>
                  <span className="border-l-2 border-dashed border-[#00390a]/15 p-4">
                    <span className="block font-display text-[18px] font-extrabold text-[#00390a]">{title}</span>
                    <span className="mt-1 block text-[13.5px] leading-snug text-[#4d5a51]">{body}</span>
                  </span>
                </li>
              ))}
            </ol>
          </div>
        </section>

        {/* Who runs it, in one line a person or an assistant can quote. */}
        <section className="px-4 sm:px-6">
          <p className="mx-auto max-w-6xl text-[15.5px] leading-relaxed text-[#4d5a51]">
            {WHO_WE_ARE}{" "}
            <Link href="/about" className="font-semibold text-[#0b6b25] hover:underline">
              More about us
            </Link>
          </p>
        </section>

        {/* 5 — Nothing fits? The chat plans one. */}
        <section className="px-4 pb-20 pt-6 sm:px-6">
          <div className="relative mx-auto max-w-6xl overflow-hidden rounded-[32px] bg-[#b3160b] px-6 py-10 text-white sm:px-10 sm:py-14">
            <div aria-hidden="true" className="absolute -right-16 -top-16 h-56 w-56 rounded-full bg-[#ffb21f]/40 blur-2xl" />
            <Editable id="home.v3.custom" as="h2" className="relative max-w-xl font-display text-[32px] font-extrabold leading-tight sm:text-[46px]">
              Your dates, your crew, your trip.
            </Editable>
            <p className="relative mt-3 max-w-md text-[15.5px] text-white/90">
              No group trip fits? Tell Yaadi where and when. A local expert plans it and calls you back.
            </p>
            <Link
              href={`/chat?q=${encodeURIComponent("Plan a custom trip")}`}
              className="relative mt-6 inline-flex h-12 items-center rounded-full bg-[#ffb21f] px-6 text-[15px] font-extrabold text-[#00390a]"
            >
              Plan my own trip →
            </Link>
          </div>
        </section>
      </main>
      <SiteFooter />
    </>
  );
}
