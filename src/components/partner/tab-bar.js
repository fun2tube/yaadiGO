"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { ChatIcon, CompassIcon, HomeIcon, ShieldIcon, SparkleIcon, UsersIcon, WalletIcon } from "@/components/icons";

const TABS = [
  { href: "/partner", label: "Home", Icon: HomeIcon, exact: true },
  { href: "/partner/trips", label: "Trips", Icon: CompassIcon },
  { href: "/partner/leads", label: "Leads", Icon: ChatIcon },
  { href: "/partner/money", label: "Money", Icon: WalletIcon },
  { href: "/partner/papers", label: "Papers", Icon: ShieldIcon },
  { href: "/partner/profile", label: "Profile", Icon: UsersIcon },
  // The phone bar has room for six; Training sits on the wide rail and as a
  // card on Home and Profile.
  { href: "/partner/training", label: "Training", Icon: SparkleIcon, railOnly: true },
];

/**
 * A floating bar for the thumb on phones, a rail on wide screens. The same
 * places either way. `badges` puts a dot on a tab that needs action.
 */
export default function PartnerTabBar({ badges = {} }) {
  const pathname = usePathname();
  const active = (tab) => (tab.exact ? pathname === tab.href : pathname.startsWith(tab.href));

  return (
    <>
      <nav
        aria-label="Partner"
        className="pb-safe fixed inset-x-0 bottom-0 z-40 px-4 lg:hidden"
      >
        <div className="glass mx-auto flex max-w-md items-center justify-between rounded-[22px] border border-paper-line p-1 shadow-[0_10px_30px_-14px_rgb(6_41_15/0.35)]">
          {TABS.filter((tab) => !tab.railOnly).map((tab) => {
            const on = active(tab);
            return (
              <Link
                key={tab.href}
                href={tab.href}
                aria-current={on ? "page" : undefined}
                className={`tap relative flex h-11 flex-1 items-center justify-center gap-1.5 rounded-[18px] text-[12.5px] font-semibold ${
                  on ? "bg-accent-soft text-accent-deep" : "text-paper-text-faint hover:text-paper-text"
                }`}
              >
                <tab.Icon size={18} />
                <span className={on ? "" : "sr-only sm:not-sr-only"}>{tab.label}</span>
                {badges[tab.href] && !on ? (
                  <span className="absolute right-[calc(50%-16px)] top-2.5 size-2 rounded-full bg-flare ring-2 ring-card" />
                ) : null}
              </Link>
            );
          })}
        </div>
      </nav>

      <nav aria-label="Partner" className="sticky top-0 hidden h-dvh w-60 shrink-0 flex-col gap-1 py-8 pr-6 lg:flex">
        <Link href="/partner" className="mb-8 flex items-baseline gap-2 px-3">
          <span className="font-grotesk text-[24px] font-extrabold">yaadigo</span>
          <span className="rounded-md bg-lime px-1.5 py-0.5 text-[10.5px] font-bold uppercase tracking-wide text-night">partner</span>
        </Link>
        {TABS.map((tab) => {
          const on = active(tab);
          return (
            <Link
              key={tab.href}
              href={tab.href}
              aria-current={on ? "page" : undefined}
              className={`tap flex h-11 items-center gap-3 rounded-2xl px-3 text-[14.5px] font-semibold ${
                on ? "bg-night text-night-text" : "text-graphite-mute hover:bg-mist-card hover:text-graphite"
              }`}
            >
              <tab.Icon size={18} />
              {tab.label}
              {badges[tab.href] ? <span className="ml-auto size-2 rounded-full bg-flare" /> : null}
            </Link>
          );
        })}
      </nav>
    </>
  );
}
