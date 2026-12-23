"use client";

import { useConcierge } from "./concierge-provider";
import { SparkleIcon } from "@/components/icons";

/**
 * The way in.
 *
 * Desktop: a labelled pill bottom-right, above the WhatsApp button.
 * Mobile: nothing here. The tab bar already has Yaadi in the middle, and a
 * second button for the same chat sat on top of prices and the ticket.
 *
 * Hidden entirely while the panel is open so it never doubles up with it.
 */
export default function ConciergeLauncher() {
  const { open, openPanel } = useConcierge();

  if (open) return null;

  return (
    <>
      {/* Desktop */}
      <button
        type="button"
        onClick={openPanel}
        className="no-print group fixed bottom-24 right-6 z-40 hidden items-center gap-2.5 rounded-full bg-ink py-3.5 pl-4 pr-5 text-[14px] font-bold text-ink-text shadow-xl shadow-ink/25 transition-transform hover:scale-105 md:flex"
      >
        <span className="flex h-6 w-6 items-center justify-center rounded-full bg-accent text-white">
          <SparkleIcon size={14} />
        </span>
        Ask Yaadi
      </button>
    </>
  );
}
