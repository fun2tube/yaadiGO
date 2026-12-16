"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import BookingsTicker from "@/components/site/bookings-ticker";
import { usePathname, useRouter } from "next/navigation";
import {
  ChevronIcon,
  SparkleIcon,
  CompassIcon,
  MapIcon,
  ReceiptIcon,
  GridIcon,
  BriefcaseIcon,
  ChatIcon,
  StarIcon,
  UsersIcon,
} from "./icons";
import BrandLogo from "./brand-logo";
import { useConcierge } from "./concierge/concierge-provider";
import NavMegaMenu from "./nav-mega-menu";
import SocialIcon, { SocialLinks } from "./social-icons";
import { CORPORATE_URL } from "@/lib/site";

/**
 * The header works like a booking app, not a row of links: three "modes"
 * (group trips, a custom trip, the tickets you already hold), a box that
 * takes a trip in plain words and hands it to the Yaadi chat, and a More
 * button for everything else.
 *
 * The admin can still rename and reorder the menu: the saved links name the
 * modes where their addresses match (once the menu has been edited), and every other saved link shows under
 * More. With nothing saved, the defaults below are used.
 */
const MODES = [
  { href: "/group-tours", label: "Group trips", Icon: CompassIcon, mega: true },
  { href: "/customized-tours", label: "Custom trip", Icon: MapIcon },
  { href: "/my-trips", label: "My tickets", Icon: ReceiptIcon },
];

const MORE_LINKS = [
  { href: "/plan", label: "AI Planner" },
  { href: "/blog", label: "Blog" },
  { href: "/corporate", label: "Corporate" },
  { href: "/offers", label: "Offers" },
  { href: "/about", label: "About" },
  { href: "/contact", label: "Contact" },
];

// Shown on the bar itself on wide screens, beside the booking modes.
const BAR_LINKS = [
  { href: "/blog", label: "Blog" },
  { href: "/corporate", label: "Corporate" },
];

const MORE_ICONS = {
  "/plan": SparkleIcon,
  "/blog": StarIcon,
  "/about": UsersIcon,
  "/contact": ChatIcon,
  "/corporate": BriefcaseIcon,
  "/offers": SparkleIcon,
};

// Shown in turn in the empty search box, so the box says what it can do.
const EXAMPLES = [
  "Manali in Feb for 4",
  "Goa under ₹15k",
  "Weekend trip from Delhi",
  "Kedarnath in May",
  "Honeymoon in Kashmir",
];

export default function SiteNavClient({ trips, links, mobileLinks, edited, socials = [], ticker = null }) {
  const pathname = usePathname() || "/";
  const router = useRouter();
  const { openPanel } = useConcierge();

  const saved = [...(links || []), ...(mobileLinks || [])];
  const modeHrefs = new Set(MODES.map((m) => m.href));
  // Only a menu the admin actually edited renames the modes; the coded
  // defaults keep the short booking-app names.
  const modes = MODES.map((m) => {
    const match = edited ? saved.find((l) => l.href === m.href) : null;
    return match?.label ? { ...m, label: match.label } : m;
  });
  const moreLinks = (() => {
    const list = saved.length ? saved : MORE_LINKS;
    const seen = new Set();
    return list.filter((l) => {
      if (!l?.href || modeHrefs.has(l.href) || seen.has(l.href)) return false;
      seen.add(l.href);
      return true;
    });
  })();

  const [more, setMore] = useState(false);
  const [mega, setMega] = useState(false);
  const [scrollY, setScrollY] = useState(0);
  const [query, setQuery] = useState("");
  const [example, setExample] = useState(0);
  const megaTimer = useRef(null);

  useEffect(() => {
    let frame = 0;
    const onScroll = () => {
      if (frame) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        setScrollY(window.scrollY);
      });
    };
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      window.removeEventListener("scroll", onScroll);
      if (frame) cancelAnimationFrame(frame);
    };
  }, []);

  useEffect(() => {
    const id = setInterval(() => setExample((i) => (i + 1) % EXAMPLES.length), 2800);
    return () => clearInterval(id);
  }, []);

  useEffect(() => {
    const onKey = (event) => {
      if (event.key === "Escape") {
        setMega(false);
        setMore(false);
      }
      // Cmd/Ctrl+K still opens the assistant.
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setMore(false);
        openPanel();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [openPanel]);

  // Close any open menu when the page changes (set during render, the
  // React way to reset state on a prop change).
  const [lastPath, setLastPath] = useState(pathname);
  if (lastPath !== pathname) {
    setLastPath(pathname);
    setMore(false);
    setMega(false);
  }

  useEffect(() => () => clearTimeout(megaTimer.current), []);

  function openMega() {
    clearTimeout(megaTimer.current);
    setMega(true);
  }
  function closeMega() {
    clearTimeout(megaTimer.current);
    megaTimer.current = setTimeout(() => setMega(false), 140);
  }

  function ask(event) {
    event.preventDefault();
    const q = query.trim().slice(0, 200);
    setQuery("");
    router.push(q ? `/chat?q=${encodeURIComponent(q)}` : "/chat");
  }

  // The home page and the chat page already open on the chat, so the box in
  // the bar stays out of the way there until the hero has scrolled off.
  const showAsk = pathname !== "/chat" && (pathname !== "/" || scrollY > 480);
  const scrolled = scrollY > 12;

  return (
    <>
    <header className="no-print fixed inset-x-0 top-0 z-50">
      {ticker?.length > 0 && <BookingsTicker lines={ticker} />}
      <div
        className={`border-b bg-[#f7f5ef]/90 backdrop-blur-xl transition-shadow duration-300 ${
          scrolled ? "border-paper-line shadow-[0_6px_24px_-12px_rgb(0_57_10/0.25)]" : "border-transparent"
        }`}
      >
        <div className="mx-auto flex h-16 max-w-7xl items-center gap-3 px-4 sm:px-6 lg:px-8">
          <Link href="/" className="flex shrink-0 items-center" aria-label="YaadiGo home">
            <BrandLogo height={46} priority />
          </Link>

          {/* Mode switch, like the bus / train / flight tabs of a booking app. */}
          <nav
            aria-label="Main"
            onMouseLeave={closeMega}
            className="hidden items-center gap-0.5 rounded-full border border-paper-line bg-white p-1 lg:flex"
          >
            {modes.map(({ href, label, Icon, mega: hasMega }) => {
              const active = pathname === href || pathname.startsWith(`${href}/`);
              return (
                <Link
                  key={href}
                  href={href}
                  onMouseEnter={() => (hasMega ? openMega() : closeMega())}
                  onFocus={() => (hasMega ? openMega() : closeMega())}
                  aria-current={active ? "page" : undefined}
                  aria-expanded={hasMega ? mega : undefined}
                  className={`flex items-center gap-1.5 whitespace-nowrap rounded-full px-3.5 py-2 text-[14px] font-bold transition-colors ${
                    active ? "bg-[#00390a] text-white" : "text-[#00390a] hover:bg-[#f7f5ef]"
                  }`}
                >
                  <Icon size={16} className={active ? "text-[#ffb21f]" : "text-[#0b6b25]"} />
                  {label}
                  {hasMega && (
                    <ChevronIcon
                      size={11}
                      dir="down"
                      className={`opacity-60 transition-transform ${mega ? "rotate-180" : ""}`}
                    />
                  )}
                </Link>
              );
            })}
          </nav>

          <div className="hidden items-center gap-1 xl:flex">
            {BAR_LINKS.map(({ href, label }) => {
              const active = pathname === href || pathname.startsWith(`${href}/`);
              return (
                <Link
                  key={href}
                  href={href}
                  aria-current={active ? "page" : undefined}
                  className={`rounded-full px-3 py-2 text-[14px] font-bold transition-colors ${
                    active ? "bg-white text-[#00390a] shadow-sm" : "text-[#00390a] hover:bg-white"
                  }`}
                >
                  {label}
                </Link>
              );
            })}
          </div>

          {/* Type the trip, Yaadi finds it. */}
          <div className="flex min-w-0 flex-1 justify-end lg:justify-center">
            {showAsk && (
              <form
                onSubmit={ask}
                role="search"
                className="flex w-full max-w-[420px] items-center gap-2 rounded-full border border-paper-line bg-white py-1 pl-3.5 pr-1 transition-shadow focus-within:border-[#0b6b25] focus-within:shadow-[0_0_0_4px_rgb(11_107_37/0.12)]"
              >
                <SparkleIcon size={16} className="shrink-0 text-[#0b6b25]" />
                <label htmlFor="nav-ask" className="sr-only">
                  Where do you want to go?
                </label>
                <input
                  id="nav-ask"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder={`Try "${EXAMPLES[example]}"`}
                  autoComplete="off"
                  className="min-w-0 flex-1 bg-transparent py-1.5 text-[16px] font-semibold text-[#00390a] outline-none placeholder:font-medium placeholder:text-paper-text-faint sm:text-[14px]"
                />
                <button
                  type="submit"
                  className="shrink-0 rounded-full bg-[#ffb21f] px-3.5 py-1.5 text-[13px] font-extrabold text-[#00390a] transition-transform active:scale-95"
                >
                  Go
                </button>
              </form>
            )}
          </div>

          {socials[0] && (
            <a
              href={socials[0].url}
              target="_blank"
              rel="noopener noreferrer me"
              aria-label={`YaadiGo on ${socials[0].label}`}
              className="hidden h-10 w-10 shrink-0 items-center justify-center rounded-full border border-paper-line bg-white text-[#00390a] transition-colors hover:border-[#0b6b25] sm:flex"
            >
              <SocialIcon network={socials[0].key} size={18} />
            </a>
          )}

          <div className="relative shrink-0">
            <button
              type="button"
              onClick={() => setMore((v) => !v)}
              aria-label={more ? "Close menu" : "More"}
              aria-expanded={more}
              className={`flex h-10 items-center gap-1.5 rounded-full border px-3 text-[14px] font-bold transition-colors ${
                more
                  ? "border-[#00390a] bg-[#00390a] text-white"
                  : "border-paper-line bg-white text-[#00390a] hover:bg-[#f7f5ef]"
              }`}
            >
              <GridIcon size={17} />
              <span className="hidden sm:inline">More</span>
            </button>

            {more && (
              <>
                <button
                  type="button"
                  aria-label="Close menu"
                  onClick={() => setMore(false)}
                  className="fixed inset-0 top-16 z-40 cursor-default bg-[#00390a]/20 backdrop-blur-[2px] lg:bg-transparent lg:backdrop-blur-0"
                />
                <MoreSheet
                  modes={modes}
                  links={moreLinks}
                  socials={socials}
                  onClose={() => setMore(false)}
                  onAsk={() => {
                    setMore(false);
                    openPanel();
                  }}
                />
              </>
            )}
          </div>
        </div>
      </div>

      {/* Destinations panel under the Group trips mode. */}
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div
          onMouseEnter={openMega}
          onMouseLeave={closeMega}
          className={`mt-2 origin-top overflow-hidden rounded-2xl border border-paper-line-strong bg-white shadow-2xl shadow-ink/10 transition-all duration-200 ${
            mega ? "visible opacity-100" : "invisible -translate-y-2 opacity-0"
          }`}
          hidden={!mega}
        >
          <NavMegaMenu
            trips={trips}
            onNavigate={() => setMega(false)}
            onAskYaadi={() => {
              setMega(false);
              openPanel();
            }}
          />
        </div>
      </div>
    </header>
    {/* The header is fixed, so the ticker's height is given back to the page here. */}
    {ticker?.length > 0 && <div aria-hidden="true" className="h-5" />}
    </>
  );
}

/**
 * Everything that is not a booking mode, as tiles. On a phone it drops in
 * under the bar as a card and also carries the modes, so nothing is lost
 * when the mode switch is hidden.
 */
function MoreSheet({ modes, links, socials, onClose, onAsk }) {
  return (
    <div className="fixed inset-x-3 top-[4.5rem] z-50 max-h-[calc(100dvh-6rem)] overflow-y-auto rounded-3xl border border-paper-line bg-white p-3 shadow-2xl shadow-[#00390a]/15 sm:absolute sm:inset-x-auto sm:right-0 sm:top-12 sm:w-[340px]">
      <div className="grid grid-cols-3 gap-2 lg:hidden">
        {modes.map(({ href, label, Icon }) => (
          <Link
            key={href}
            href={href}
            onClick={onClose}
            className="flex flex-col items-center gap-1.5 rounded-2xl bg-[#00390a] px-2 py-3 text-center text-[12px] font-bold text-white active:scale-95"
          >
            <Icon size={20} className="text-[#ffb21f]" />
            {label}
          </Link>
        ))}
      </div>

      <div className="mt-2 grid grid-cols-2 gap-2 lg:mt-0">
        {links.map((link) => {
          const Icon = MORE_ICONS[link.href] || CompassIcon;
          return (
            <Link
              key={link.href}
              href={link.href}
              onClick={onClose}
              className="flex items-center gap-2.5 rounded-2xl bg-[#f7f5ef] px-3 py-3 text-[14px] font-bold text-[#00390a] transition-colors hover:bg-[#efeadb] active:scale-[0.98]"
            >
              <Icon size={18} className="shrink-0 text-[#0b6b25]" />
              <span className="truncate">{link.label}</span>
            </Link>
          );
        })}
      </div>

      <button
        type="button"
        onClick={onAsk}
        className="mt-2 flex w-full items-center justify-between gap-2 rounded-2xl bg-[#ffb21f] px-4 py-3 text-left text-[14px] font-extrabold text-[#00390a] active:scale-[0.98]"
      >
        <span className="flex items-center gap-2">
          <SparkleIcon size={17} /> Ask Yaadi a question
        </span>
        <ChevronIcon size={14} />
      </button>

      {socials.length > 0 && (
        <div className="mt-2 flex items-center justify-between rounded-2xl bg-[#f7f5ef] px-4 py-2.5">
          <span className="text-[13px] font-bold text-[#00390a]">Follow the trips</span>
          <SocialLinks links={socials} size={19} linkClassName="flex h-9 w-9 items-center justify-center rounded-full bg-white text-[#00390a]" />
        </div>
      )}

      {!links.some((l) => l.href === "/corporate") && (
        <a
          href={CORPORATE_URL}
          className="mt-1 block py-2 text-center text-[13px] font-semibold text-paper-text-muted"
        >
          Booking for a company? For Corporate →
        </a>
      )}
    </div>
  );
}
