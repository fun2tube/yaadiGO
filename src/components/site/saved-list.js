"use client";

import Link from "next/link";
import Ticket from "@/components/site/ticket";
import { useSavedTrips } from "@/lib/site/saved-trips";
import SaveTrip from "@/components/site/save-trip";

export default function SavedList({ trips }) {
  const saved = useSavedTrips();
  const list = saved.map((slug) => trips.find((t) => t.slug === slug)).filter(Boolean);
  if (!list.length)
    return (
      <p className="rounded-[22px] bg-white p-6 text-[15px] text-[#4d5a51] ring-1 ring-[#00390a]/10">
        Nothing saved yet. Tap the heart on any trip and it lands here.{" "}
        <Link href="/group-tours" className="font-bold text-[#0b6b25] underline">See the trips</Link>
      </p>
    );
  return (
    <ul className="grid gap-3 sm:grid-cols-2">
      {list.map((t) => (
        <li key={t.slug} className="flex items-center gap-2">
          <Ticket trip={t} className="flex-1" />
          <SaveTrip slug={t.slug} className="shrink-0 !px-2.5" />
        </li>
      ))}
    </ul>
  );
}
