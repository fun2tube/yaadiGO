"use client";

import { useEffect, useMemo, useState } from "react";
import { groupTours } from "@/lib/tours";
import { byVibe, fromPrice, inMonth, monthLabel, openDepartures, openMonths, vibesFor } from "@/lib/site/trip-picks";
import TourCard from "./tour-card";

/**
 * The group-trip shelf. Two quick ways in, both thumb-sized and scrollable
 * sideways on a phone: a vibe (weekend, budget, filling fast, a theme) and a
 * month. A home-page chip lands here already set, through ?vibe=.
 */
export default function GroupToursListing({ tours: allTours = groupTours }) {
  const vibes = useMemo(() => vibesFor(allTours), [allTours]);
  const months = useMemo(() => openMonths(allTours), [allTours]);
  const [vibe, setVibe] = useState("all");
  const [month, setMonth] = useState("");
  const [sort, setSort] = useState("departure");

  // Read once on arrival, so a shared or home-page link opens on its vibe.
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const wanted = params.get("vibe");
    const wantedMonth = params.get("month");
    // eslint-disable-next-line react-hooks/set-state-in-effect -- one read of the address on arrival
    if (wanted && vibes.some((v) => v.key === wanted)) setVibe(wanted);
    if (wantedMonth && months.includes(wantedMonth)) setMonth(wantedMonth);
  }, [vibes, months]);

  // Keep the address in step, so the filtered shelf is the link that gets shared.
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (vibe === "all") params.delete("vibe");
    else params.set("vibe", vibe);
    if (month) params.set("month", month);
    else params.delete("month");
    const query = params.toString();
    window.history.replaceState(null, "", `${window.location.pathname}${query ? `?${query}` : ""}`);
  }, [vibe, month]);

  const tours = useMemo(() => {
    let list = byVibe(allTours, vibe).filter((t) => inMonth(t, month));
    const next = (t) => String(openDepartures(t)[0]?.start ?? "9999");
    if (sort === "departure") list = [...list].sort((a, b) => next(a).localeCompare(next(b)));
    if (sort === "price-asc") list = [...list].sort((a, b) => fromPrice(a) - fromPrice(b));
    if (sort === "price-desc") list = [...list].sort((a, b) => fromPrice(b) - fromPrice(a));
    return list;
  }, [allTours, vibe, month, sort]);

  const chip = (on) =>
    `tap shrink-0 rounded-full px-4 py-2 text-[13.5px] font-bold transition-colors ${
      on ? "bg-accent-deep text-white" : "bg-card text-paper-text ring-1 ring-paper-line-strong hover:ring-accent/50"
    }`;

  return (
    <section className="mx-auto max-w-6xl px-4 py-8 sm:px-8 sm:py-10">
      <div className="-mx-4 overflow-x-auto px-4 pb-1 [scrollbar-width:none] sm:mx-0 sm:px-0">
        <div role="group" aria-label="Pick a vibe" className="flex w-max gap-2 sm:w-auto sm:flex-wrap">
          {vibes.map((v) => (
            <button key={v.key} type="button" aria-pressed={vibe === v.key} onClick={() => setVibe(v.key)} className={chip(vibe === v.key)}>
              {v.label}
              {v.key !== "all" ? <span className="ml-1.5 opacity-55">{v.count}</span> : null}
            </button>
          ))}
        </div>
      </div>

      {months.length > 1 ? (
        <div className="-mx-4 mt-3 overflow-x-auto px-4 [scrollbar-width:none] sm:mx-0 sm:px-0">
          <div role="group" aria-label="Pick a month" className="flex w-max items-center gap-1 rounded-full bg-paper-dim p-1">
            {["", ...months].map((m) => (
              <button
                key={m || "any"}
                type="button"
                aria-pressed={month === m}
                onClick={() => setMonth(m)}
                className={`tap rounded-full px-3.5 py-1.5 text-[12.5px] font-bold transition-colors ${
                  month === m ? "bg-card text-accent-deep shadow-sm" : "text-paper-text-muted hover:text-paper-text"
                }`}
              >
                {m ? monthLabel(m) : "Any month"}
              </button>
            ))}
          </div>
        </div>
      ) : null}

      <div className="mt-5 flex items-center justify-between gap-3">
        <p className="text-[13px] font-semibold text-paper-text-muted" aria-live="polite">
          {tours.length} {tours.length === 1 ? "trip" : "trips"}
        </p>
        <label className="flex items-center gap-2 text-[12px] font-semibold text-paper-text-faint">
          Sort
          <select
            value={sort}
            onChange={(e) => setSort(e.target.value)}
            className="rounded-full border border-paper-line-strong bg-card px-3 py-1.5 text-[13px] font-semibold text-paper-text"
          >
            <option value="departure">Leaving soonest</option>
            <option value="price-asc">Price: low to high</option>
            <option value="price-desc">Price: high to low</option>
          </select>
        </label>
      </div>

      {tours.length === 0 && (
        <p className="mt-8 rounded-3xl border border-dashed border-paper-line-strong p-10 text-center text-[14px] text-paper-text-muted">
          Nothing open for that pick right now.{" "}
          <button
            type="button"
            onClick={() => {
              setVibe("all");
              setMonth("");
            }}
            className="font-bold text-accent-deep underline"
          >
            Show every trip
          </button>
        </p>
      )}

      <div className="mt-4 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
        {tours.map((tour, i) => (
          <TourCard key={tour.slug} tour={tour} index={i} />
        ))}
      </div>
    </section>
  );
}
