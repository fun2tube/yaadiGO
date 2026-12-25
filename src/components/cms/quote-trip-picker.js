"use client";

import { useEffect, useState } from "react";
import { money } from "@/lib/crm/schema";
import { getImage } from "@/lib/media";

/**
 * Start a quotation from a trip on the website.
 *
 * Picking one brings its day plan, photos and inclusions into this quotation.
 * It asks first when there is already a plan here, because two taps should
 * never undo half an hour of somebody's changes.
 */

const field =
  "w-full rounded-lg border border-paper-line-strong bg-paper px-3 py-2 text-[13.5px] outline-none focus:border-accent";

export default function QuoteTripPicker({ place, days, suggested = [], applied, current, onPick, onUndo, onPlan }) {
  const hasPlan = Boolean(current);
  const [opened, setOpen] = useState(false);
  // Nothing chosen yet, also after an undo: the list is simply there.
  const open = opened || (!applied && !hasPlan);
  const [query, setQuery] = useState("");
  const [found, setFound] = useState(null);
  const [busy, setBusy] = useState(null);
  const [waiting, setWaiting] = useState(null);
  const [error, setError] = useState(null);

  useEffect(() => {
    const q = query.trim();
    if (q.length < 2) return undefined;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const params = new URLSearchParams({ q, ...(days ? { days: String(days) } : {}) });
        const response = await fetch(`/api/admin/quotations/trips?${params}`, { signal: controller.signal });
        const data = await response.json();
        if (!response.ok) throw new Error(data.message);
        setError(null);
        setFound({ q, trips: data.trips });
      } catch (err) {
        if (err.name !== "AbortError") setError("Couldn't search the trips. Try again.");
      }
    }, 250);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [query, days]);

  const searching = query.trim().length >= 2;
  const trips = searching ? found?.trips ?? [] : suggested;

  async function pick(card) {
    setBusy(card.slug);
    setError(null);
    try {
      const response = await fetch(`/api/admin/quotations/trips?${new URLSearchParams({ kind: card.kind, slug: card.slug })}`);
      const data = await response.json();
      if (!response.ok) throw new Error(data.message);
      if (hasPlan) setWaiting(data.trip);
      else choose(data.trip);
    } catch (err) {
      setError(err.message || "Couldn't open that trip.");
    } finally {
      setBusy(null);
    }
  }

  function choose(trip) {
    onPick(trip);
    setWaiting(null);
    setOpen(false);
    setQuery("");
  }

  const photo = current?.photo?.url || getImage(current?.photo?.id)?.src || null;
  const missing = applied?.missing ?? [];

  return (
    <section className="rounded-2xl border border-paper-line bg-card p-4" aria-label="Trip">
      {current || applied ? (
        <div className="flex items-center gap-3">
          {photo && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={photo} alt="" className="h-16 w-20 shrink-0 rounded-xl bg-paper-dim object-cover" />
          )}
          <div className="min-w-0 flex-1">
            <h2 className="text-[15px] font-bold leading-snug text-paper-text">{current?.title ?? applied.title}</h2>
            <p className="mt-0.5 flex flex-wrap gap-x-4 text-[13px] font-bold text-accent-deep">
              <button type="button" onClick={onPlan} className="py-1">
                {current ? `See the ${current.days === 1 ? "day" : `${current.days} days`}` : "Write the days"}
              </button>
              <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} className="py-1">
                {open ? "Close the list" : "Change trip"}
              </button>
              {onUndo && (
                <button type="button" onClick={onUndo} className="py-1">
                  Undo
                </button>
              )}
            </p>
          </div>
        </div>
      ) : (
        <h2 className="text-[15px] font-bold text-paper-text">Which trip?</h2>
      )}

      {missing.length > 0 && !applied.days?.length && !current && (
        <p className="mt-2 text-[12.5px] text-paper-text">The website has no day plan for this trip yet.</p>
      )}

      {waiting && (
        <div className="mt-3 rounded-xl border border-warn/40 bg-warn/10 p-3" role="alert">
          <p className="text-[13px] font-semibold text-paper-text">
            Replace the day plan and photos here with {waiting.title}?
          </p>
          <div className="mt-2.5 flex flex-wrap gap-2">
            <button type="button" onClick={() => choose(waiting)} className="rounded-lg bg-accent px-3.5 py-2 text-[13px] font-bold text-white">
              Replace
            </button>
            <button type="button" onClick={() => setWaiting(null)} className="rounded-lg border border-paper-line-strong px-3.5 py-2 text-[13px] font-bold text-paper-text">
              Keep mine
            </button>
          </div>
        </div>
      )}

      {open && !waiting && (
        <div className="mt-3">
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search for a trip or place"
            aria-label="Search trips"
            className={field}
          />
          {trips.length > 0 ? (
            <ul className="mt-2.5 grid gap-2 sm:grid-cols-2">
              {trips.map((trip) => (
                <li key={`${trip.kind}-${trip.slug}`}>
                  <button
                    type="button"
                    onClick={() => pick(trip)}
                    disabled={Boolean(busy)}
                    className="flex w-full items-center gap-3 rounded-xl border border-paper-line-strong p-2 text-left hover:border-accent disabled:opacity-50"
                  >
                    {trip.photo ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={trip.photo} alt="" loading="lazy" className="h-14 w-20 shrink-0 rounded-lg bg-paper-dim object-cover" />
                    ) : (
                      <span className="h-14 w-20 shrink-0 rounded-lg bg-paper-dim" />
                    )}
                    <span className="min-w-0">
                      <span className="block text-[13px] font-bold leading-snug text-paper-text">{trip.title}</span>
                      <span className="mt-0.5 block text-[11.5px] leading-snug text-paper-text-muted">
                        {[busy === trip.slug ? "Opening…" : trip.duration, trip.price ? `${money(trip.price)} pp` : null, trip.days ? null : "no day plan yet"].filter(Boolean).join(" · ")}
                      </span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          ) : searching ? (
            <p className="mt-2.5 text-[12.5px] text-paper-text-muted">
              {found?.q === query.trim() ? `No trip on the website goes to “${query.trim()}”. Fill in the price below, or let AI draft it under More.` : "Searching…"}
            </p>
          ) : (
            <p className="mt-2.5 text-[12.5px] text-paper-text-muted">
              {place ? `No trip on the website matches “${place}”. Search a place nearby, fill in the price below, or let AI draft it under More.` : "Search for the place they want, or just fill in the price below."}
            </p>
          )}
        </div>
      )}
      {error && <p className="mt-2 text-[12.5px] font-semibold text-danger">{error}</p>}
    </section>
  );
}
