import Link from "next/link";
import Img from "@/components/img";
import { getImage } from "@/lib/media";
import { placeOf } from "@/lib/package-filters";

/**
 * Homepage: customised trips, below the fixed departures (Pankaj, Dec 18,
 * 2026). Private trips planned around the traveller's dates: a tap leads to
 * the trip and its free quote form, never to a booking.
 *
 * Shows the places with most trips as chips, and one trip per place in turn
 * (Himachal first when it has the most), so the row is varied.
 */
export function pickCustomised(packages, limit = 8) {
  const ready = packages.filter((p) => p.fromPrice > 0 && getImage(p.cardImageId));
  const byPlace = new Map();
  for (const p of ready) {
    const key = placeOf(p);
    if (!byPlace.has(key)) byPlace.set(key, []);
    byPlace.get(key).push(p);
  }
  const places = [...byPlace.entries()].sort((a, b) => b[1].length - a[1].length);
  const picks = [];
  for (let round = 0; picks.length < limit && places.some(([, list]) => list[round]); round++) {
    for (const [, list] of places) if (list[round] && picks.length < limit) picks.push(list[round]);
  }
  return { picks, places: places.map(([name, list]) => ({ name, count: list.length })) };
}

export default function CustomisedTrips({ packages }) {
  const { picks, places } = pickCustomised(packages);
  if (!picks.length) return null;
  const total = packages.length;

  return (
    <section id="customised" className="scroll-mt-20 px-4 py-12 sm:px-6 lg:py-16">
      <div className="mx-auto max-w-6xl">
        <p className="text-[12px] font-bold uppercase tracking-widest text-[#0b6b25]">Customised trips</p>
        <div className="flex flex-wrap items-end justify-between gap-3">
          <h2 className="mt-1 font-display text-[34px] font-extrabold leading-tight text-[#00390a] sm:text-[44px]">
            Your dates. Your crew. Your trip.
          </h2>
          <Link href="/customized-tours" className="rounded-full bg-[#00390a] px-4 py-2 text-[13px] font-bold text-[#ffb21f]">
            See all {total} trips →
          </Link>
        </div>
        <p className="mt-2 max-w-xl text-[15px] leading-relaxed text-[#4d5a51]">
          Private trips planned around you. Pick one, tell us your dates, and get a free quote.
        </p>

        <div className="-mx-4 mt-5 flex gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none] sm:mx-0 sm:flex-wrap sm:px-0">
          {places.slice(0, 8).map((p) => (
            <Link
              key={p.name}
              href={`/customized-tours?where=${encodeURIComponent(p.name)}`}
              className="shrink-0 rounded-full bg-white px-3.5 py-2 text-[13px] font-bold text-[#00390a] ring-1 ring-[#00390a]/10"
            >
              {p.name} <span className="text-[#0b6b25]">{p.count}</span>
            </Link>
          ))}
        </div>

        <ul className="-mx-4 mt-5 flex snap-x gap-3 overflow-x-auto px-4 pb-2 [scrollbar-width:none] sm:mx-0 sm:grid sm:grid-cols-2 sm:px-0 lg:grid-cols-4">
          {picks.map((p) => (
            <li key={p.slug} className="w-[72%] shrink-0 snap-start sm:w-auto">
              <Link href={`/customized-tours/${p.slug}`} className="group block overflow-hidden rounded-[22px] bg-white ring-1 ring-[#00390a]/8">
                <span className="relative block aspect-[4/3] overflow-hidden bg-[#e9e5d8]">
                  <Img id={p.cardImageId} fill sizes="(min-width: 1024px) 270px, (min-width: 640px) 45vw, 72vw" className="object-cover transition-transform duration-500 group-hover:scale-105" />
                  <span className="absolute left-3 top-3 rounded-full bg-white/90 px-2.5 py-1 text-[11.5px] font-bold text-[#00390a]">{p.duration}</span>
                </span>
                <span className="block p-3.5">
                  <span className="block text-[12px] font-bold uppercase tracking-wide text-[#0b6b25]">{placeOf(p)}</span>
                  <span className="mt-0.5 line-clamp-2 block font-display text-[17px] font-extrabold leading-snug text-[#00390a]">{p.title}</span>
                  <span className="mt-2 flex items-baseline justify-between text-[13px] text-[#4d5a51]">
                    <span>
                      from <b className="text-[16px] text-[#00390a]">₹{p.fromPrice.toLocaleString("en-IN")}</b>
                    </span>
                    <span className="font-bold text-[#b3160b]">Get quote →</span>
                  </span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
