import Link from "next/link";
import Img from "./img";
import { getImage } from "@/lib/media";
import { FILLING_FAST_SEATS, fewestSeats, fromPrice, openDepartures, rupees, shortDay, tripDays } from "@/lib/site/trip-picks";

/**
 * One group-trip card, shared by the home page and /group-tours so the two
 * can't drift apart. Built for a thumb on a phone: the photo carries the
 * name, and under it sit the three things that decide a tap: the next dates,
 * how many seats are left, and what it takes to lock one.
 */

// Flat colour per theme when a trip has no photo yet.
const THEME_ART = {
  Mountains: "#0c3818",
  Beach: "#0b6b25",
  Culture: "#7a2a12",
  Relaxation: "#5c4a24",
};

export default function TourCard({ tour, index = 0 }) {
  const imageId = tour.cardImageId ?? tour.slug;
  const hasPhoto = !tour.cardImageHidden && Boolean(getImage(imageId));
  const open = openDepartures(tour);
  const dates = open.slice(0, 3);
  const more = open.length - dates.length;
  const seats = fewestSeats(tour);
  const fast = seats > 0 && seats <= FILLING_FAST_SEATS;
  const days = tripDays(tour);
  const price = fromPrice(tour);

  return (
    <Link
      data-reveal
      style={{ "--reveal-delay": `${Math.min(index, 5) * 70}ms` }}
      href={`/group-tours/${tour.slug}`}
      className="tap group flex flex-col overflow-hidden rounded-[22px] bg-card ring-1 ring-paper-line transition-all duration-300 hover:-translate-y-1 hover:shadow-xl hover:shadow-accent-deep/10 hover:ring-accent/30"
    >
      <div className="relative aspect-[4/3] w-full overflow-hidden">
        {hasPhoto ? (
          <Img
            id={imageId}
            cmsId={tour.cardImageCmsId}
            fill
            sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 360px"
            className="object-cover transition-transform duration-700 group-hover:scale-105"
          />
        ) : (
          <div className="absolute inset-0" style={{ background: THEME_ART[tour.theme] ?? "#0c3818" }} />
        )}
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-accent-deep/75"
          style={{ maskImage: "linear-gradient(to top, #000 0%, rgb(0 0 0 / 0.55) 30%, transparent 62%)" }}
        />

        <div className="absolute inset-x-3 top-3 flex items-start justify-between gap-2">
          <span className="inline-flex items-center gap-1 rounded-full bg-white/92 px-2.5 py-1 text-[11px] font-bold text-accent-deep">
            <VerifiedMark />
            Verified departure
          </span>
          {fast ? (
            <span className="rounded-full bg-accent-bright px-2.5 py-1 text-[11px] font-extrabold text-accent-deep">
              {seats} slot{seats === 1 ? "" : "s"} left
            </span>
          ) : null}
        </div>

        <div className="absolute inset-x-4 bottom-3.5">
          <p className="text-[12px] font-semibold text-white/85">
            {tour.destination}
            {days ? ` · ${days} days` : tour.duration ? ` · ${tour.duration}` : ""}
          </p>
          <h3 className="mt-0.5 font-display text-[21px] font-extrabold leading-[1.15] text-white [text-wrap:balance]">{tour.title}</h3>
        </div>
      </div>

      <div className="flex flex-1 flex-col gap-3.5 p-4">
        {dates.length ? (
          <ul aria-label="Next dates" className="flex flex-wrap gap-1.5">
            {dates.map((d) => (
              <li
                key={d.id ?? d.start}
                className={`rounded-full px-2.5 py-1 text-[12px] font-bold ${
                  d.seatsLeft <= FILLING_FAST_SEATS ? "bg-sun-soft text-warn" : "bg-paper-dim text-paper-text"
                }`}
              >
                {shortDay(d.start)}
              </li>
            ))}
            {more > 0 ? <li className="px-1.5 py-1 text-[12px] font-semibold text-paper-text-faint">+{more} more</li> : null}
          </ul>
        ) : (
          <p className="text-[12.5px] font-semibold text-paper-text-faint">New dates coming soon</p>
        )}

        <div className="mt-auto flex items-end justify-between gap-3">
          <p className="leading-tight">
            <span className="block text-[11px] font-semibold text-paper-text-faint">From</span>
            <span className="font-display text-[20px] font-extrabold tabular-nums text-paper-text">{rupees(price)}</span>
            <span className="text-[12px] font-medium text-paper-text-faint"> /person</span>
          </p>
          {tour.advanceAmount && dates.length ? (
            <span className="rounded-2xl bg-accent px-3.5 py-2 text-center text-[12px] font-bold leading-tight text-white transition-transform group-hover:scale-[1.03]">
              Book a slot
              <span className="block text-[11px] font-semibold text-white/80">with {rupees(tour.advanceAmount)}</span>
            </span>
          ) : (
            <span className="text-[13px] font-bold text-accent">See trip</span>
          )}
        </div>
      </div>
    </Link>
  );
}

/** The Verified Departures seal: a green rosette with a tick. */
export function VerifiedMark({ size = 12 }) {
  return (
    <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill="none">
      <path d="M12 1.8 14.7 4.3l3.6-.4.8 3.6 3.1 1.9-1.6 3.3.9 3.5-3.4 1.4-1.5 3.3-3.6-.9L12 22l-3-2-3.6.9-1.5-3.3-3.4-1.4.9-3.5-1.6-3.3L2.9 7.5l.8-3.6 3.6.4Z" fill="#0b6b25" />
      <path d="m8.2 12.2 2.6 2.5 5-5.2" stroke="#fff" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
