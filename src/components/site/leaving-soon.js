"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import Ticket from "@/components/site/ticket";

/**
 * The departures board, like show times at a cinema: a strip of dates that
 * have a trip leaving, tap one and the tickets below are just that day's.
 * "All" shows the soonest few across every date.
 */
export default function LeavingSoon({ trips, limit = 8 }) {
  const rows = useMemo(
    () =>
      trips
        .flatMap((trip) => trip.departures.map((departure) => ({ trip, departure })))
        .sort((a, b) => a.departure.start.localeCompare(b.departure.start)),
    [trips]
  );
  const days = useMemo(() => [...new Set(rows.map((r) => r.departure.start))].slice(0, 24), [rows]);
  const [day, setDay] = useState("all");

  const shown = (day === "all" ? rows : rows.filter((r) => r.departure.start === day)).slice(0, limit);

  return (
    <div>
      <div className="-mx-4 flex snap-x gap-2 overflow-x-auto px-4 pb-2 [scrollbar-width:none] sm:mx-0 sm:px-0">
        <button
          type="button"
          onClick={() => setDay("all")}
          aria-pressed={day === "all"}
          className={`flex h-[72px] w-[64px] flex-shrink-0 snap-start flex-col items-center justify-center rounded-2xl text-[13px] font-extrabold ${
            day === "all" ? "bg-[#00390a] text-[#ffb21f]" : "bg-white text-[#00390a] ring-1 ring-[#00390a]/10"
          }`}
        >
          All
          <span className="text-[10.5px] font-semibold opacity-75">{rows.length}</span>
        </button>
        {days.map((iso) => {
          const d = new Date(`${iso}T00:00:00`);
          const on = iso === day;
          const count = rows.filter((r) => r.departure.start === iso).length;
          return (
            <button
              key={iso}
              type="button"
              onClick={() => setDay(iso)}
              aria-pressed={on}
              className={`flex h-[72px] w-[60px] flex-shrink-0 snap-start flex-col items-center justify-center rounded-2xl transition-colors ${
                on ? "bg-[#00390a] text-white" : "bg-white text-[#13221a] ring-1 ring-[#00390a]/10 hover:ring-[#0b6b25]"
              }`}
            >
              <span className={`text-[10.5px] font-bold uppercase ${on ? "text-[#ffb21f]" : "text-[#677169]"}`}>
                {d.toLocaleDateString("en-IN", { weekday: "short" })}
              </span>
              <span className="font-display text-[22px] font-extrabold leading-none">{d.getDate()}</span>
              <span className="text-[10.5px] font-semibold uppercase">
                {d.toLocaleDateString("en-IN", { month: "short" })}
                {count > 1 ? ` ·${count}` : ""}
              </span>
            </button>
          );
        })}
      </div>

      <div className="mt-4 grid gap-3 md:grid-cols-2">
        {shown.map(({ trip, departure }) => (
          <Ticket key={`${trip.slug}-${departure.id}`} trip={trip} departure={departure} />
        ))}
      </div>
      <Link
        href="/group-tours"
        className="mt-5 inline-flex h-12 items-center rounded-full bg-[#00390a] px-6 text-[14.5px] font-bold text-white"
      >
        See every trip →
      </Link>
    </div>
  );
}
