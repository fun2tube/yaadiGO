"use client";

import Link from "next/link";
import { userCan } from "@/lib/crm/schema";
import NotificationBell from "@/components/cms/notification-bell";
import CommandPalette, { useCommandPalette } from "@/components/cms/command-palette";

/**
 * The desktop top bar: search first, because on a desk the fastest way to a
 * record is typing its name, then the one action people start most, then
 * notifications and who is signed in. Phones keep their own header and tabs.
 */
export default function AdminTopBar({ user, unread = 0 }) {
  const [open, setOpen] = useCommandPalette();
  const initials = String(user?.name ?? "?")
    .split(/\s+/)
    .map((part) => part[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();

  return (
    <>
      <div className="sticky top-0 z-30 hidden h-16 items-center gap-3 border-b border-paper-line bg-paper/85 px-8 backdrop-blur-xl lg:flex">
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="flex h-10 w-full max-w-md items-center gap-2.5 rounded-xl border border-paper-line bg-card px-3.5 text-left text-[13.5px] text-paper-text-faint transition-colors hover:border-paper-line-strong"
        >
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
            <circle cx="11" cy="11" r="7" />
            <path d="m20 20-3.5-3.5" />
          </svg>
          <span className="flex-1">Search leads, bookings, trips, agents</span>
          <kbd className="rounded-md border border-paper-line bg-paper px-1.5 py-0.5 font-mono text-[10.5px] text-paper-text-muted">
            Ctrl K
          </kbd>
        </button>

        <div className="ml-auto flex items-center gap-2">
          {userCan(user, "quotations.write") && (
            <Link
              href="/admin/quotations/new"
              className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-ink px-4 text-[13px] font-semibold text-ink-text transition-colors hover:bg-ink-soft"
            >
              <span className="text-accent-bright">+</span> New quote
            </Link>
          )}
          <NotificationBell initialUnread={unread} />
          <span
            className="flex h-9 w-9 items-center justify-center rounded-full bg-accent-soft font-display text-[12.5px] font-bold text-accent-deep"
            title={user?.name}
          >
            {initials}
          </span>
        </div>
      </div>
      <CommandPalette user={user} open={open} onClose={() => setOpen(false)} />
    </>
  );
}
