"use client";

import { track } from "@/lib/analytics/track";

import { useState } from "react";
import { WhatsAppIcon, LinkIcon, ArrowIcon } from "@/components/icons";

/**
 * Share a trip with friends: WhatsApp first (that's where group trips get
 * planned), copy link for an Instagram story's link sticker, and the phone's
 * own share sheet where it has one. The link carries a share tag so Traffic
 * can show how many visits and bookings came from shares, and a referral code
 * when the sharer has one.
 */
export default function ShareTrip({ path, title, price, refCode = null, tone = "light" }) {
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState(false);

  const link = (medium) => {
    const url = new URL(path, typeof window === "undefined" ? "https://www.yaadigo.com" : window.location.origin);
    url.searchParams.set("utm_source", "share");
    url.searchParams.set("utm_medium", medium);
    if (refCode) url.searchParams.set("ref", refCode);
    return url.toString();
  };
  const text = `${title}${price ? ` from ₹${Number(price).toLocaleString("en-IN")}` : ""} on YaadiGo. Coming?`;

  async function native() {
    track("share_clicked", { path, via: "native" });
    try {
      await navigator.share({ title, text, url: link("native") });
    } catch {
      // Closing the sheet throws; nothing to do.
    }
  }

  async function copy() {
    track("share_clicked", { path, via: "copy" });
    try {
      await navigator.clipboard.writeText(link("copy"));
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  }

  const btn =
    tone === "dark"
      ? "bg-white/20 text-white backdrop-blur-sm hover:bg-white/30"
      : "border border-paper-line bg-white text-[#00390a] hover:border-[#0b6b25]";

  return (
    <div className="relative inline-flex">
      <button
        type="button"
        onClick={() => (typeof navigator !== "undefined" && navigator.share && window.matchMedia("(pointer: coarse)").matches ? native() : setOpen((v) => !v))}
        aria-expanded={open}
        className={`flex items-center gap-1.5 rounded-full px-3.5 py-2 text-[13px] font-bold transition-colors active:scale-95 ${btn}`}
      >
        <ArrowIcon size={14} className="-rotate-45" /> Share with the squad
      </button>
      {open && (
        <div role="menu" className="absolute left-0 top-full z-30 mt-2 w-60 rounded-2xl border border-paper-line bg-white p-2 text-[#00390a] shadow-xl">
          <a
            role="menuitem"
            href={`https://wa.me/?text=${encodeURIComponent(`${text} ${link("whatsapp")}`)}`}
            target="_blank"
            rel="noopener noreferrer"
            onClick={() => track("share_clicked", { path, via: "whatsapp" })}
            className="flex items-center gap-2.5 rounded-xl px-3 py-2.5 text-[13.5px] font-bold hover:bg-[#f7f5ef]"
          >
            <WhatsAppIcon size={17} className="text-[#0b6b25]" /> Send on WhatsApp
          </a>
          <button
            role="menuitem"
            type="button"
            onClick={copy}
            className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-left text-[13.5px] font-bold hover:bg-[#f7f5ef]"
          >
            <LinkIcon size={17} className="text-[#0b6b25]" /> {copied ? "Link copied" : "Copy link"}
          </button>
          <p className="px-3 pb-1 pt-0.5 text-[11.5px] leading-snug text-paper-text-muted">
            For an Instagram story, copy the link and add it as a link sticker.
          </p>
        </div>
      )}
    </div>
  );
}
