"use client";

import ShareTrip from "@/components/share-trip";
import SaveTrip from "@/components/site/save-trip";
import { SeatsNote } from "@/components/site/nudges";
import { track } from "@/lib/analytics/track";
import { useEffect, useState } from "react";
import TicketBooking from "./booking/ticket-booking";
import TripCaptainCard from "./booking/trip-captain-card";
import { captainFor } from "@/lib/trip-captain";
import Ticket from "./site/ticket";
import { slimTrip } from "@/lib/site/slim-trips";
import Img from "./img";
import { getImage } from "@/lib/media";
import { quickEnquiryHref, whatsappLink } from "@/lib/site";
import Link from "next/link";
import InShort from "./site/in-short";
import GuideLinks from "./site/guide-links";
import TripList from "./site/trip-list";
import { CalendarIcon, UsersIcon, CheckIcon, AlertIcon, ChevronIcon, WhatsAppIcon } from "./icons";

// The first day starts open. By position, not by `day.day === 1`: trips edited
// in the admin store day numbers as text ("1", or "1–2"), so that check left
// every managed trip's itinerary fully closed (found 2026-11-03 comparing pages
// before and after moving the coded trips into the database).
function ItineraryDay({ day, first = false }) {
  const [open, setOpen] = useState(first);
  return (
    <div className="border-b border-paper-line py-4">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="flex w-full items-center justify-between gap-4 text-left"
      >
        <span className="flex items-center gap-3">
          <span className="flex h-7 w-7 flex-shrink-0 items-center justify-center rounded-full bg-accent/15 text-[12px] font-semibold text-accent-deep">
            {day.day}
          </span>
          <span className="text-[14.5px] font-semibold text-paper-text">{day.title}</span>
        </span>
        <ChevronIcon size={16} dir={open ? "down" : "right"} className="text-paper-text-faint" />
      </button>
      {/* Always in the page, only hidden when closed: search engines and
          assistants read the page without tapping. */}
      {day.detail && (
        <p className={`mt-2.5 pl-10 text-[13.5px] leading-relaxed text-paper-text-muted ${open ? "" : "hidden"}`}>
          {day.detail}
        </p>
      )}
    </div>
  );
}

export default function TourDetail({ tour, related, similar = [], guides = [], inShort = null, seatsNote = null }) {
  useEffect(() => {
    track("trip_viewed", { trip: tour.slug, price: tour.price });
  }, [tour.slug, tour.price]);
  return (
    <>
      {seatsNote?.on && <SeatsNote departures={tour.departures} maxSeats={seatsNote.maxSeats} tripSlug={tour.slug} />}
      {/* Hero: the place, big, on a rounded photo card. Name, length and the
          seal up front; everything else is below the booking. */}
      <section className="px-3 pt-20 sm:px-6 sm:pt-24">
        <div className="relative mx-auto max-w-6xl overflow-hidden rounded-[32px] bg-[#00390a]">
          {getImage(tour.coverImageId || tour.slug) && (
            <Img id={tour.coverImageId || tour.slug} fill priority sizes="100vw" className="object-cover" />
          )}
          <div
            aria-hidden="true"
            className="absolute inset-0 bg-[#00390a]/80"
            style={{ maskImage: "linear-gradient(to top, #000 15%, transparent 75%)" }}
          />
          <div className="relative flex min-h-[360px] flex-col justify-end p-5 sm:min-h-[440px] sm:p-9">
            <nav aria-label="Breadcrumb" className="mb-auto flex items-center gap-1.5 text-[12px] font-semibold text-white/85">
              <Link href="/group-tours" className="rounded-full bg-white/15 px-3 py-1.5 backdrop-blur-sm hover:bg-white/25">
                ← All trips
              </Link>
            </nav>
            <div className="flex flex-wrap gap-2">
              <span className="rounded-full bg-[#ffb21f] px-3 py-1 text-[11.5px] font-extrabold uppercase tracking-wide text-[#00390a]">
                Verified departure
              </span>
              <span className="rounded-full bg-white/20 px-3 py-1 text-[11.5px] font-bold text-white backdrop-blur-sm">
                {tour.duration}
              </span>
            </div>
            <h1 className="mt-3 font-display text-[36px] font-extrabold leading-[1.02] text-white [text-wrap:balance] sm:text-[56px]">
              {tour.title}
            </h1>
            <p className="mt-2 text-[14px] font-medium text-white/85">{tour.destination}</p>
            <div className="mt-4 flex flex-wrap gap-x-5 gap-y-2 text-[13px] font-semibold text-white/90">
              <span className="flex items-center gap-1.5">
                <CalendarIcon size={14} /> Next: {tour.nextDeparture}
              </span>
              <span className="flex items-center gap-1.5">
                <UsersIcon size={14} /> {tour.groupSize}
              </span>
            </div>
            <div className="mt-4 flex flex-wrap items-center gap-2">
              <ShareTrip path={`/group-tours/${tour.slug}`} title={tour.title} price={tour.price} tone="dark" />
              <SaveTrip slug={tour.slug} tone="dark" />
            </div>
          </div>
        </div>
      </section>

      <div className="mx-auto flex max-w-6xl flex-col gap-10 px-4 pb-32 pt-6 sm:px-6 lg:flex-row lg:items-start lg:gap-12 lg:pb-16">
        <div className="min-w-0 flex-1">
          {inShort && <InShort {...inShort} className="mb-8" />}
          {tour.heroNote && <p className="mb-8 text-[15.5px] leading-relaxed text-paper-text-muted">{tour.heroNote}</p>}
          {tour.highlights?.length > 0 && (
            <section className="mb-8">
              <h2 className="font-display text-[24px] font-extrabold text-[#00390a]">Why this trip</h2>
              <ul className="mt-3 flex flex-col gap-2">
                {tour.highlights.map((item) => (
                  <li key={item} className="flex gap-2 text-[14px] leading-relaxed text-paper-text-muted">
                    <CheckIcon size={14} color="var(--color-good)" className="mt-1 flex-shrink-0" />
                    {item}
                  </li>
                ))}
              </ul>
            </section>
          )}
          {(() => {
            const next = tour.departures?.find((d) => d.seatsLeft > 0) ?? tour.departures?.[0];
            const captain = captainFor(tour, next);
            return captain ? (
              <section className="mb-8">
                <TripCaptainCard captain={captain} />
              </section>
            ) : null;
          })()}
          <section>
            <h2 className="font-display text-[24px] font-extrabold text-[#00390a]">
              Day by day
            </h2>
            <div className="mt-3">
              {tour.itinerary.map((day, index) => (
                <ItineraryDay key={day.day} day={day} first={index === 0} />
              ))}
            </div>
          </section>

          <section className="mt-10 grid gap-8 sm:grid-cols-2">
            <div>
              <h2 className="flex items-center gap-2 font-display text-[20px] font-extrabold text-[#00390a]">
                <CheckIcon size={17} color="var(--color-good)" /> Inclusions
              </h2>
              <ul className="mt-3 flex flex-col gap-2">
                {tour.inclusions.map((item) => (
                  <li key={item} className="flex gap-2 text-[13.5px] leading-relaxed text-paper-text-muted">
                    <CheckIcon size={14} color="var(--color-good)" className="mt-0.5 flex-shrink-0" />
                    {item}
                  </li>
                ))}
              </ul>
            </div>
            <div>
              <h2 className="flex items-center gap-2 font-display text-[20px] font-extrabold text-[#00390a]">
                <AlertIcon size={16} color="var(--color-brass)" /> Exclusions
              </h2>
              <ul className="mt-3 flex flex-col gap-2">
                {tour.exclusions.map((item) => (
                  <li key={item} className="text-[13.5px] leading-relaxed text-paper-text-muted">
                    {item}
                  </li>
                ))}
              </ul>
            </div>
          </section>

          {tour.knowBefore?.length > 0 && (
            <section className="mt-10">
              <h2 className="font-display text-[20px] font-extrabold text-[#00390a]">Good to know</h2>
              <ul className="mt-3 flex list-disc flex-col gap-2 pl-5 text-[13.5px] leading-relaxed text-paper-text-muted">
                {tour.knowBefore.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
            </section>
          )}

          {tour.faq?.length > 0 && (
          <section className="mt-10">
            <h2 className="font-display text-[20px] font-extrabold text-[#00390a]">
              Questions before you book
            </h2>
            <div className="mt-3 flex flex-col divide-y divide-paper-line">
              {tour.faq.map((item) => (
                <details key={item.q} className="group py-3.5">
                  <summary className="flex cursor-pointer list-none items-center justify-between text-[14px] font-medium text-paper-text">
                    {item.q}
                    <ChevronIcon size={14} className="text-paper-text-faint transition-transform group-open:rotate-90" />
                  </summary>
                  <p className="mt-2 text-[13.5px] leading-relaxed text-paper-text-muted">{item.a}</p>
                </details>
              ))}
            </div>
          </section>
          )}

          <GuideLinks guides={guides} className="mt-12 border-t border-paper-line pt-8" />

          {similar.length > 0 && (
            <section className="mt-12 border-t border-paper-line pt-8">
              <h2 className="font-display text-[20px] font-extrabold text-[#00390a]">Prefer your own dates?</h2>
              <p className="mt-1 text-[13.5px] leading-relaxed text-paper-text-muted">
                Private trips to the same places, planned around you.
              </p>
              <div className="mt-4">
                <TripList trips={similar} />
              </div>
            </section>
          )}

          {related.length > 0 && (
            <section className="mt-12 border-t border-paper-line pt-8">
              <h2 className="font-display text-[20px] font-extrabold text-[#00390a]">
                Group trips to compare
              </h2>
              <div className="mt-4 flex flex-col gap-3">
                {related.map((r) => {
                  const t = slimTrip(r);
                  return <Ticket key={r.slug} trip={t} departure={t.departures[0]} more={Math.max(0, t.departures.length - 1)} />;
                })}
              </div>
            </section>
          )}
        </div>

        <aside className="order-first w-full flex-shrink-0 lg:order-none lg:sticky lg:top-24 lg:w-[400px]">
          <TicketBooking tour={tour} />

          <a
            href={quickEnquiryHref(
              `Hi, I'd like to know more about ${tour.title} (${tour.nextDeparture})`
            )}
            {...(whatsappLink("") ? { target: "_blank", rel: "noopener noreferrer" } : {})}
            className="mt-3 flex items-center justify-center gap-2 rounded-xl border border-paper-line-strong px-5 py-3 text-[13.5px] font-semibold text-paper-text transition-colors hover:border-accent"
          >
            <WhatsAppIcon size={16} /> Ask about this trip
          </a>
        </aside>
      </div>
    </>
  );
}
