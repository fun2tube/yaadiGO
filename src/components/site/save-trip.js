"use client";

import { toggleSaved, useSavedTrips } from "@/lib/site/saved-trips";
import { track } from "@/lib/analytics/track";

/** The heart. Saved trips are listed at /saved. */
export default function SaveTrip({ slug, tone = "light", className = "" }) {
  const saved = useSavedTrips().includes(slug);
  const dark = tone === "dark";
  return (
    <button
      type="button"
      aria-pressed={saved}
      aria-label={saved ? "Remove from saved trips" : "Save this trip"}
      onClick={() => {
        if (toggleSaved(slug)) track("trip_saved", { trip: slug });
      }}
      className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-2 text-[13px] font-bold transition-transform active:scale-90 ${
        dark ? "bg-white/15 text-white hover:bg-white/25" : "bg-white text-[#00390a] ring-1 ring-[#00390a]/15"
      } ${className}`}
    >
      <svg viewBox="0 0 24 24" width="17" height="17" aria-hidden="true" className={saved ? "text-[#b3160b]" : ""}>
        <path
          d="M12 20.5s-7.5-4.4-7.5-10.2A4.3 4.3 0 0 1 12 7.4a4.3 4.3 0 0 1 7.5 2.9c0 5.8-7.5 10.2-7.5 10.2Z"
          fill={saved ? "currentColor" : "none"}
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinejoin="round"
        />
      </svg>
      {saved ? "Saved" : "Save"}
    </button>
  );
}
