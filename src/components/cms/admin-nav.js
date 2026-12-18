"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, usePathname } from "next/navigation";
import { ChevronIcon, GridIcon } from "@/components/icons";
import BrandLogo from "@/components/brand-logo";
import { userCan } from "@/lib/crm/schema";
import NotificationBell from "@/components/cms/notification-bell";
import InstallApp from "@/components/install-app";
import { TABS, groupTabs, groupForPath } from "@/components/cms/admin-nav-items";

/**
 * Bottom tab bar on phones, sidebar on desktop — the same links, rendered
 * where each device puts navigation. Written once rather than as two
 * components, so a new section can never appear in one and not the other.
 */
export default function AdminNav({ user }) {
  const pathname = usePathname();
  const router = useRouter();

  const [moreOpen, setMoreOpen] = useState(false);

  // The sidebar shows one section at a time: headings stay closed until
  // clicked, and the section holding the current page opens on its own, so the
  // menu stays short and the page you are on is never hidden (Pankaj, Dec 12:
  // "it should not always open... the time I click the sales, it should open").
  const activeGroup = groupForPath(pathname);
  const [openGroup, setOpenGroup] = useState(activeGroup);
  const [seenGroup, setSeenGroup] = useState(activeGroup);
  if (seenGroup !== activeGroup) {
    setSeenGroup(activeGroup);
    setOpenGroup(activeGroup);
  }

  const isActive = (tab) =>
    tab.exact ? pathname === tab.href : pathname.startsWith(tab.href);

  const visible = TABS.filter(
    (tab) =>
      !tab.permission ||
      userCan(user, tab.permission) ||
      (tab.alsoPermission ?? []).some((p) => userCan(user, p))
  );

  // A phone bottom bar holds five. Everything else goes behind "More" —
  // promised by the comment above since the panel was written and never
  // built, so below 1024 px Trips, Departures, Pages, Invoices, Reports and
  // Team could not be reached at all (found 2026-10-14).
  const primary = visible.filter((tab) => tab.primary);
  const others = visible.filter((tab) => !tab.primary);
  const bottom = others.length > 0 ? primary.slice(0, 4) : primary.slice(0, 5);
  const inMore = [...primary.slice(bottom.length), ...others];
  const moreActive = inMore.some((tab) => isActive(tab));

  // Escape closes the sheet; following a link in it closes it too (onClick).
  useEffect(() => {
    if (!moreOpen) return undefined;
    const onKey = (event) => event.key === "Escape" && setMoreOpen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [moreOpen]);


  async function signOut() {
    await fetch("/api/admin/logout", { method: "POST" });
    router.push("/admin/login");
    router.refresh();
  }

  return (
    <>
      {/* Desktop sidebar: light, with iris marking where you are. */}
      <aside className="sticky top-0 hidden h-dvh w-60 shrink-0 flex-col border-r border-paper-line bg-card px-3 py-5 lg:flex">
        <Link href="/admin" className="mb-6 flex shrink-0 items-center gap-2.5 px-2.5" aria-label="YaadiGo admin home">
          <BrandLogo height={34} />
          <span className="rounded-md bg-accent-soft px-1.5 py-0.5 font-mono text-[9px] uppercase leading-none tracking-[0.14em] text-accent-deep">
            Admin
          </span>
        </Link>

        <nav aria-label="Admin sections" className="-mr-1 flex min-h-0 flex-1 flex-col gap-0.5 overflow-y-auto pr-1">
          {groupTabs(visible).map((group) => {
            const link = (tab, nested) => (
              <Link
                key={tab.href}
                href={tab.href}
                aria-current={isActive(tab) ? "page" : undefined}
                className={`relative flex items-center gap-2.5 rounded-xl py-2 text-[13.5px] font-semibold transition-colors ${
                  nested ? "pl-9 pr-3" : "px-3"
                } ${
                  isActive(tab)
                    ? "bg-accent-soft text-accent-deep"
                    : "text-paper-text-muted hover:bg-paper hover:text-paper-text"
                }`}
              >
                {isActive(tab) && (
                  <span className="absolute left-0 top-1/2 h-4 w-[3px] -translate-y-1/2 rounded-full bg-accent" aria-hidden="true" />
                )}
                {!nested && <tab.Icon size={16} />}
                {tab.label}
              </Link>
            );
            if (!group.label) {
              return (
                <div key="home" className="mb-2 flex flex-col gap-0.5">
                  {group.tabs.map((tab) => link(tab, false))}
                </div>
              );
            }
            const open = openGroup === group.label;
            const holdsCurrent = group.tabs.some((tab) => isActive(tab));
            const GroupIcon = group.tabs[0].Icon;
            const panelId = `admin-group-${group.label.replace(/[^a-z]+/gi, "-").toLowerCase()}`;
            return (
              <div key={group.label} className="flex flex-col gap-0.5">
                <button
                  type="button"
                  onClick={() => setOpenGroup((current) => (current === group.label ? null : group.label))}
                  aria-expanded={open}
                  aria-controls={panelId}
                  className={`flex items-center gap-2.5 rounded-xl px-3 py-2 text-left text-[13.5px] font-semibold transition-colors hover:bg-paper ${
                    holdsCurrent && !open ? "text-accent-deep" : open ? "text-paper-text" : "text-paper-text-muted hover:text-paper-text"
                  }`}
                >
                  <GroupIcon size={16} />
                  <span className="flex-1">{group.label}</span>
                  <ChevronIcon size={14} dir={open ? "down" : "right"} className="text-paper-text-faint" />
                </button>
                {open && (
                  <div id={panelId} className="mb-1 flex flex-col gap-0.5">
                    {group.tabs.map((tab) => link(tab, true))}
                  </div>
                )}
              </div>
            );
          })}
        </nav>

        <div className="mt-2 flex shrink-0 flex-col gap-0.5 border-t border-paper-line pt-3">
          <Link
            href="/"
            className="flex items-center gap-1.5 rounded-xl px-3 py-2 text-[13px] font-semibold text-paper-text-muted hover:text-paper-text"
          >
            View site <ChevronIcon size={12} />
          </Link>
          <Link
            href="/admin/security"
            className="rounded-xl px-3 py-2 text-[13px] font-semibold text-paper-text-muted hover:text-paper-text"
          >
            Sign-in security
          </Link>
          <button
            type="button"
            onClick={signOut}
            className="rounded-xl px-3 py-2 text-left text-[13px] font-semibold text-paper-text-faint hover:text-flare"
          >
            Sign out
          </button>
        </div>
      </aside>

      {/* Mobile header */}
      <header className="fixed inset-x-0 top-0 z-40 flex items-center justify-between border-b border-paper-line bg-paper/95 px-4 py-3 backdrop-blur-xl lg:hidden">
        <Link href="/admin" className="flex items-center gap-2" aria-label="YaadiGo admin home">
          <BrandLogo height={30} />
          <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-paper-text-faint">
            Admin
          </span>
        </Link>
        <div className="flex items-center gap-1">
          <InstallApp label="Install" />
          <Link
            href="/"
            className="rounded-lg px-2.5 py-1.5 text-[12px] font-semibold text-paper-text-muted"
          >
            View site
          </Link>
          <NotificationBell />
          <Link href="/admin/security" className="rounded-lg px-2 py-1.5 text-[12px] font-semibold text-paper-text-faint">
            Security
          </Link>
          <button
            type="button"
            onClick={signOut}
            className="rounded-lg px-2.5 py-1.5 text-[12px] font-semibold text-paper-text-faint"
          >
            Sign out
          </button>
        </div>
      </header>

      {/* Mobile bottom tabs */}
      <nav
        aria-label="Admin"
        className="fixed inset-x-0 bottom-0 z-40 border-t border-paper-line bg-paper/95 backdrop-blur-xl lg:hidden"
        style={{ paddingBottom: "env(safe-area-inset-bottom)" }}
      >
        <div className="mx-auto flex max-w-lg">
          {bottom.map((tab) => (
            <Link
              key={tab.href}
              href={tab.href}
              aria-current={isActive(tab) ? "page" : undefined}
              className="flex flex-1 flex-col items-center gap-1 px-1 pb-2 pt-2.5"
            >
              <span
                className={`flex h-8 w-full max-w-[52px] items-center justify-center rounded-xl transition-colors ${
                  isActive(tab) ? "bg-accent/12 text-accent-deep" : "text-paper-text-faint"
                }`}
              >
                <tab.Icon size={18} />
              </span>
              <span
                className={`text-[10px] font-bold ${
                  isActive(tab) ? "text-paper-text" : "text-paper-text-faint"
                }`}
              >
                {tab.label}
              </span>
            </Link>
          ))}
          {inMore.length > 0 && (
            <button
              type="button"
              onClick={() => setMoreOpen((open) => !open)}
              aria-expanded={moreOpen}
              aria-controls="admin-more-sheet"
              className="flex flex-1 flex-col items-center gap-1 px-1 pb-2 pt-2.5"
            >
              <span
                className={`flex h-8 w-full max-w-[52px] items-center justify-center rounded-xl transition-colors ${
                  moreOpen || moreActive ? "bg-accent/12 text-accent-deep" : "text-paper-text-faint"
                }`}
              >
                <GridIcon size={18} />
              </span>
              <span
                className={`text-[10px] font-bold ${
                  moreOpen || moreActive ? "text-paper-text" : "text-paper-text-faint"
                }`}
              >
                More
              </span>
            </button>
          )}
        </div>
      </nav>

      {/* The More sheet: every other section this person can open, two taps
          from anywhere. */}
      {moreOpen && (
        <div className="fixed inset-0 z-30 lg:hidden" role="dialog" aria-modal="true" aria-label="More sections">
          <button
            type="button"
            aria-label="Close"
            onClick={() => setMoreOpen(false)}
            className="absolute inset-0 bg-ink/30"
          />
          <div
            id="admin-more-sheet"
            className="absolute inset-x-0 bottom-0 rounded-t-3xl border-t border-paper-line bg-paper px-4 pb-24 pt-4 shadow-2xl"
            style={{ paddingBottom: "calc(env(safe-area-inset-bottom) + 84px)" }}
          >
            <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-paper-line-strong" aria-hidden="true" />
            <div className="mx-auto flex max-h-[60dvh] max-w-lg flex-col gap-3 overflow-y-auto">
              {groupTabs(inMore).map((group) => (
                <div key={group.label ?? "home"}>
                  {group.label && (
                    <p className="mb-1.5 px-1 font-mono text-[10px] font-semibold uppercase tracking-[0.14em] text-paper-text-faint">
                      {group.label}
                    </p>
                  )}
                  <div className="grid grid-cols-3 gap-2">
                    {group.tabs.map((tab) => (
                      <Link
                        key={tab.href}
                        href={tab.href}
                        aria-current={isActive(tab) ? "page" : undefined}
                        onClick={() => setMoreOpen(false)}
                        className={`flex flex-col items-center gap-1.5 rounded-2xl border px-2 py-3 text-[12.5px] font-bold ${
                          isActive(tab)
                            ? "border-accent/40 bg-accent/10 text-accent-deep"
                            : "border-paper-line bg-card text-paper-text"
                        }`}
                      >
                        <tab.Icon size={20} />
                        {tab.label}
                      </Link>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
