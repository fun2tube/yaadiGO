"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { track } from "@/lib/analytics/track";

// Two light nudges, both off until switched on in Admin → Site settings.
// Neither covers the page or blocks a tap, each shows at most once per visit
// (sessionStorage), and neither appears in admin, the partner area, a ticket
// or checkout, where a pop-up would get in the way of paying.

const QUIET = /^\/(admin|partner|trip\/|pdf|q\/|my-trips)/;

function onceThisVisit(key) {
  try {
    if (sessionStorage.getItem(key)) return false;
    sessionStorage.setItem(key, "1");
    return true;
  } catch {
    return false;
  }
}

function Card({ children, onClose, className = "" }) {
  return (
    <div
      role="status"
      className={`no-print fixed z-40 animate-[fade-up_.35s_ease] rounded-[22px] bg-white p-4 pr-10 shadow-2xl shadow-[#00390a]/20 ring-1 ring-[#00390a]/10 ${className}`}
    >
      {children}
      <button type="button" onClick={onClose} aria-label="Close" className="absolute right-2 top-2 grid h-8 w-8 place-items-center rounded-full text-[18px] text-[#7b857e] hover:bg-[#f7f5ef]">
        ×
      </button>
    </div>
  );
}

/** Slides up when someone looks about to leave: cursor to the top on desktop, a fast scroll back up on a phone. */
export function ExitNudge({ line, code }) {
  const pathname = usePathname() || "/";
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (QUIET.test(pathname)) return undefined;
    let armed = false;
    const arm = setTimeout(() => (armed = true), 8000);
    const show = () => {
      if (!armed || !onceThisVisit("yg_exit_nudge")) return;
      setOpen(true);
      track("exit_nudge_shown");
    };
    const onLeave = (e) => {
      if (e.clientY <= 0 && !e.relatedTarget) show();
    };
    let lastY = window.scrollY;
    let lastT = performance.now();
    const onScroll = () => {
      const y = window.scrollY;
      const t = performance.now();
      if (lastY - y > 700 && t - lastT < 700 && y < 400) show();
      if (t - lastT > 700) {
        lastY = y;
        lastT = t;
      }
    };
    document.addEventListener("mouseout", onLeave);
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      clearTimeout(arm);
      document.removeEventListener("mouseout", onLeave);
      window.removeEventListener("scroll", onScroll);
    };
  }, [pathname]);

  if (!open) return null;
  return (
    <Card onClose={() => setOpen(false)} className="inset-x-3 bottom-24 sm:inset-x-auto sm:bottom-6 sm:left-6 sm:w-[360px]">
      <p className="font-display text-[18px] font-extrabold leading-tight text-[#00390a]">{line}</p>
      {code && (
        <p className="mt-1.5 text-[13.5px] text-[#4d5a51]">
          Use <span className="rounded-md border border-dashed border-[#0b6b25] px-1.5 font-mono font-bold text-[#0b6b25]">{code}</span> at checkout.
        </p>
      )}
      <Link
        href="/#departures"
        onClick={() => {
          track("exit_nudge_clicked");
          setOpen(false);
        }}
        className="mt-3 inline-flex rounded-full bg-[#ffb21f] px-4 py-2 text-[13.5px] font-extrabold text-[#00390a]"
      >
        See trips leaving soon
      </Link>
    </Card>
  );
}

/** A small corner note on a trip page when its next date is nearly full. Real seat counts only. */
export function SeatsNote({ departures, maxSeats, tripSlug }) {
  const [low, setLow] = useState(null);

  useEffect(() => {
    const today = new Date(Date.now() + 330 * 60000).toISOString().slice(0, 10);
    const next = (departures ?? []).find((d) => d.start > today && d.seatsLeft > 0);
    if (!next || next.seatsLeft > maxSeats) return undefined;
    const id = setTimeout(() => {
      if (onceThisVisit(`yg_seats_${tripSlug}`)) setLow(next);
    }, 6000);
    return () => clearTimeout(id);
  }, [departures, maxSeats, tripSlug]);

  if (!low) return null;
  const when = new Date(`${low.start}T00:00:00+05:30`).toLocaleDateString("en-IN", { day: "numeric", month: "short" });
  return (
    <Card onClose={() => setLow(null)} className="bottom-24 left-3 w-[260px] sm:bottom-6 sm:left-6">
      <p className="text-[14px] font-bold text-[#00390a]">
        {low.seatsLeft === 1 ? "1 seat left" : `${low.seatsLeft} seats left`} on {when}
      </p>
      <a
        href="#book"
        onClick={() => {
          track("seats_note_clicked", { trip: tripSlug });
          setLow(null);
        }}
        className="mt-1 inline-block text-[13px] font-bold text-[#b3160b] underline underline-offset-2">
        Grab yours
      </a>
    </Card>
  );
}
