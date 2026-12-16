"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { agoLabel } from "@/lib/site/ticker-shared";

/**
 * One line at a time from real recent bookings, at the very top of the site.
 * The lines come from the server only when the ticker is on and there are
 * enough real bookings; this component never makes one up.
 */
export default function BookingsTicker({ lines }) {
  const [i, setI] = useState(0);
  const [now, setNow] = useState(null);

  useEffect(() => {
    const tick = () => {
      setNow(Date.now());
      setI((n) => (n + 1) % lines.length);
    };
    const first = setTimeout(() => setNow(Date.now()), 0);
    const id = setInterval(tick, 4500);
    return () => {
      clearTimeout(first);
      clearInterval(id);
    };
  }, [lines.length]);

  const line = lines[i % lines.length];
  const body = (
    <span key={i} className="inline-flex animate-[fade-up_.4s_ease] items-center gap-2">
      <span className="h-1.5 w-1.5 shrink-0 animate-pulse rounded-full bg-[#ffb21f]" aria-hidden="true" />
      <span className="truncate">{line.text}</span>
      {now && <span className="shrink-0 text-white/60">· {agoLabel(line.at, now)}</span>}
    </span>
  );

  return (
    <div className="flex h-5 items-center justify-center overflow-hidden bg-[#00390a] px-4 text-[11.5px] font-semibold text-white" aria-live="off">
      {line.slug ? (
        <Link href={`/group-tours/${line.slug}`} className="min-w-0 hover:underline">
          {body}
        </Link>
      ) : (
        body
      )}
    </div>
  );
}
