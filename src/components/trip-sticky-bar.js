"use client";

import { useEffect, useState } from "react";
import { fromPrice, rupees } from "@/lib/site/trip-picks";

/**
 * The phone's bottom bar on a trip page: the one thing a traveller arriving
 * from a reel needs, which is the price and a way to hold a seat, plus a way
 * to send the trip to the friends they'd go with. It replaces the site-wide
 * bottom nav on trip pages (see mobile-bar.js), so there is only ever one bar.
 * Desktop keeps the sticky booking panel and never shows this.
 */
export default function TripStickyBar({ tour }) {
  const [copied, setCopied] = useState(false);
  const [canShare, setCanShare] = useState(false);

  useEffect(() => {
    // navigator only exists in the browser, so this has to wait for mount.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setCanShare(typeof navigator !== "undefined" && typeof navigator.share === "function");
  }, []);

  const price = fromPrice(tour);
  const advance = tour.advanceAmount;

  const share = async () => {
    const url = window.location.href.split("#")[0];
    const text = `${tour.title}, ${tour.duration}. Coming?`;
    if (canShare) {
      try {
        await navigator.share({ title: tour.title, text, url });
        return;
      } catch {
        // Closing the share sheet throws; nothing to do.
        return;
      }
    }
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      window.open(`https://wa.me/?text=${encodeURIComponent(`${text} ${url}`)}`, "_blank", "noopener");
    }
  };

  const whatsappShare = () => {
    const url = window.location.href.split("#")[0];
    window.open(
      `https://wa.me/?text=${encodeURIComponent(`${tour.title}, ${tour.duration}. Coming? ${url}`)}`,
      "_blank",
      "noopener"
    );
  };

  return (
    <div className="no-print fixed inset-x-0 bottom-0 z-50 border-t border-paper-line bg-paper/95 px-4 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3 backdrop-blur-xl lg:hidden">
      <div className="mx-auto flex max-w-xl items-center gap-2.5">
        <div className="min-w-0 flex-1 leading-tight">
          {price != null && (
            <p className="text-[11.5px] text-paper-text-muted">
              From <span className="text-[15px] font-bold text-paper-text">{rupees(price)}</span>/person
            </p>
          )}
          <p className="truncate text-[11.5px] font-medium text-accent-deep">
            {advance ? `Hold a seat with ${rupees(advance)}` : "Seats open now"}
          </p>
        </div>
        <button
          type="button"
          onClick={canShare ? share : whatsappShare}
          aria-label={canShare ? "Share this trip" : "Send this trip on WhatsApp"}
          className="flex h-11 w-11 flex-shrink-0 items-center justify-center rounded-full border border-paper-line-strong text-paper-text active:scale-95"
        >
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M4 12v7a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-7" />
            <path d="M16 6l-4-4-4 4" />
            <path d="M12 2v13" />
          </svg>
        </button>
        {!canShare && (
          <button
            type="button"
            onClick={share}
            className="h-11 flex-shrink-0 rounded-full border border-paper-line-strong px-3 text-[12px] font-semibold text-paper-text active:scale-95"
          >
            {copied ? "Copied" : "Copy link"}
          </button>
        )}
        <a
          href="#book"
          className="flex h-11 flex-shrink-0 items-center rounded-full bg-[#ffb21f] px-5 text-[14px] font-bold text-[#00390a] active:scale-95"
        >
          Lock my seat
        </a>
      </div>
    </div>
  );
}
