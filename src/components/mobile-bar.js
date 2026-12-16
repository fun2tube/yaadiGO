"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  ReceiptIcon,
  CompassIcon,
  SparkleIcon,
  MapIcon,
  WhatsAppIcon,
  ChatIcon,
} from "./icons";

/**
 * The app-style bottom bar. On phones this is the primary navigation and the
 * primary CTA surface — every route someone actually converts through is one
 * thumb-reach away, the way a native app would do it.
 *
 * Notes on the details that matter on real devices:
 * - `pb-[env(safe-area-inset-bottom)]` keeps it clear of the iPhone home
 *   indicator; without it the labels sit under the gesture bar.
 * - `h-[100dvh]`-style dynamic units elsewhere depend on this bar not
 *   overlapping content, so layout.js reserves space with a spacer.
 * - It hides while scrolling down and returns on scroll up, so it never
 *   covers what you are reading — but it always returns instantly.
 */

// The middle tab is the chat, raised like a camera button: on a phone it is
// the way in for anyone who knows what they want but not which trip.
const TABS = [
  { href: "/group-tours", label: "Trips", Icon: CompassIcon },
  { href: "/customized-tours", label: "Custom", Icon: MapIcon },
  { href: "/chat", label: "Yaadi", Icon: SparkleIcon, center: true },
  { href: "/my-trips", label: "Tickets", Icon: ReceiptIcon },
];

export default function MobileBar({ whatsappHref }) {
  const pathname = usePathname();
  const [hidden, setHidden] = useState(false);

  useEffect(() => {
    let last = window.scrollY;
    let frame = 0;

    const onScroll = () => {
      if (frame) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        const y = window.scrollY;
        // Ignore rubber-banding at the very top, and small jitters.
        if (y < 80 || Math.abs(y - last) < 8) {
          if (y < 80) setHidden(false);
          last = y;
          return;
        }
        setHidden(y > last);
        last = y;
      });
    };

    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      window.removeEventListener("scroll", onScroll);
      if (frame) cancelAnimationFrame(frame);
    };
  }, []);

  // A trip page has its own bottom bar (price, share, Lock my seat), so the
  // site nav steps aside there and the phone never shows two bars.
  if (/^\/group-tours\/[^/]+\/?$/.test(pathname || "") || pathname === "/chat") return null;

  const isWhatsApp = whatsappHref.startsWith("http");

  // A floating dock rather than a strip of links: deep green, rounded,
  // lifted off the edge, the chat raised in the middle like a shutter button.
  return (
    <nav
      aria-label="Primary"
      className={`no-print fixed inset-x-3 bottom-3 z-50 transition-transform duration-300 md:hidden ${
        hidden ? "translate-y-[calc(100%+24px)]" : "translate-y-0"
      }`}
      style={{ marginBottom: "env(safe-area-inset-bottom)" }}
    >
      <div className="mx-auto flex max-w-md items-end justify-between rounded-[22px] bg-[#00390a] px-1.5 shadow-[0_12px_32px_-10px_rgb(0_57_10/0.6)]">
        {TABS.map(({ href, label, Icon, center }) => {
          const active = pathname === href || pathname.startsWith(`${href}/`);
          if (center) {
            return (
              <Link key={href} href={href} className="flex flex-1 flex-col items-center gap-1 pb-2">
                <span className="-mt-5 flex h-[54px] w-[54px] items-center justify-center rounded-[18px] bg-[#ffb21f] text-[#00390a] shadow-lg shadow-black/20 ring-4 ring-[#00390a] transition-transform active:scale-90">
                  <Icon size={24} />
                </span>
                <span className="text-[10px] font-extrabold tracking-tight text-[#ffb21f]">{label}</span>
              </Link>
            );
          }
          return (
            <Link
              key={href}
              href={href}
              aria-current={active ? "page" : undefined}
              className="flex flex-1 flex-col items-center gap-1 pb-2 pt-2.5"
            >
              <Icon size={20} className={active ? "text-[#ffb21f]" : "text-white/65"} />
              <span className={`text-[10px] font-bold tracking-tight ${active ? "text-white" : "text-white/65"}`}>
                {label}
              </span>
              <span
                aria-hidden="true"
                className={`h-1 w-1 rounded-full ${active ? "bg-[#ffb21f]" : "bg-transparent"}`}
              />
            </Link>
          );
        })}

        {/* The quick-enquiry tab. Falls back to /contact when no WhatsApp
            number is configured, so the dock is never one tab short. */}
        <a
          href={whatsappHref}
          {...(isWhatsApp ? { target: "_blank", rel: "noopener noreferrer" } : {})}
          className="flex flex-1 flex-col items-center gap-1 pb-2 pt-2.5"
        >
          <span className="flex h-5 items-center text-[#25D366]">
            {isWhatsApp ? <WhatsAppIcon size={20} /> : <ChatIcon size={20} />}
          </span>
          <span className="text-[10px] font-bold tracking-tight text-white/65">
            {isWhatsApp ? "WhatsApp" : "Enquire"}
          </span>
          <span aria-hidden="true" className="h-1 w-1" />
        </a>
      </div>
    </nav>
  );
}
