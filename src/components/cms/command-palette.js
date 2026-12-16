"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { userCan } from "@/lib/crm/schema";
import { TABS } from "@/components/cms/admin-nav-items";
import { rankMatches } from "@/lib/admin/search-shared";

/**
 * ⌘K: one box that finds a lead, a booking, a trip or an agent by name, phone
 * or reference, and jumps to any screen — so the desk stops clicking through
 * the sidebar to reach a record they already know the name of.
 *
 * Screens and quick actions are matched in the browser and show instantly;
 * records come from /api/admin/search once two characters are typed, and a
 * newer keystroke cancels the older request so results never arrive out of
 * order. Everything shown is already scoped to what this person may open.
 */

const CREATE = [
  { label: "New quotation", href: "/admin/quotations/new", permission: "quotations.write" },
  { label: "Assign agents to trips", href: "/admin/partners/assign", permission: "partners.write" },
  { label: "Check agent papers", href: "/admin/partners?status=applied", permission: "partners.read" },
  { label: "Approve agent departures", href: "/admin/partners/review", permission: "partners.read" },
  { label: "New leads", href: "/admin/leads?stage=new", permission: "leads.read" },
];

function allowed(user, entry) {
  return (
    !entry.permission ||
    userCan(user, entry.permission) ||
    (entry.alsoPermission ?? []).some((p) => userCan(user, p))
  );
}

export function useCommandPalette() {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const onKey = (event) => {
      const typing = event.target instanceof HTMLElement && event.target.closest("input, textarea, select, [contenteditable]");
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setOpen((current) => !current);
      } else if (event.key === "/" && !typing) {
        event.preventDefault();
        setOpen(true);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  return [open, setOpen];
}

export default function CommandPalette({ user, open, onClose }) {
  // Mounted fresh on every open, so the query and cursor always start empty.
  return open ? <PaletteBody user={user} onClose={onClose} /> : null;
}

function PaletteBody({ user, onClose }) {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [found, setFound] = useState({ q: "", results: [] });
  const [cursor, setCursor] = useState(0);

  const screens = useMemo(
    () =>
      TABS.filter((tab) => allowed(user, tab)).map((tab) => ({
        kind: "Go to",
        id: tab.href,
        title: tab.label,
        href: tab.href,
      })),
    [user]
  );
  const actions = useMemo(
    () => CREATE.filter((a) => allowed(user, a)).map((a) => ({ kind: "Do", id: a.href, title: a.label, href: a.href })),
    [user]
  );

  const q = query.trim();
  const searchable = q.length >= 2;

  // Records for the query, debounced; a newer keystroke aborts the older
  // request. Results are stored with the query they answer, so a stale
  // answer is simply never shown and "loading" needs no state of its own.
  useEffect(() => {
    if (!searchable) return undefined;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const res = await fetch(`/api/admin/search?q=${encodeURIComponent(q)}`, { signal: controller.signal });
        const body = res.ok ? await res.json() : { results: [] };
        setFound({ q, results: body.results ?? [] });
      } catch (error) {
        if (error.name !== "AbortError") setFound({ q, results: [] });
      }
    }, 140);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [q, searchable]);

  const loading = searchable && found.q !== q;
  const results = useMemo(() => {
    if (!q) return [...actions, ...screens];
    const records = searchable && found.q === q ? found.results : [];
    const local = rankMatches(q, [...actions, ...screens], (item) => [item.title]).slice(0, 5);
    return [...records, ...local];
  }, [q, searchable, found, actions, screens]);

  const go = useCallback(
    (item) => {
      if (!item) return;
      onClose();
      router.push(item.href);
    },
    [onClose, router]
  );

  const active = Math.min(cursor, Math.max(0, results.length - 1));

  function onKeyDown(event) {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      setCursor((c) => Math.min(c + 1, results.length - 1));
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setCursor((c) => Math.max(c - 1, 0));
    } else if (event.key === "Enter") {
      event.preventDefault();
      go(results[active]);
    } else if (event.key === "Escape") {
      onClose();
    }
  }

  // Group consecutive rows by kind for headings, keeping one flat index.
  let lastKind = null;

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center px-4 pt-[12vh]" role="dialog" aria-modal="true" aria-label="Search and jump">
      <button type="button" aria-label="Close" onClick={onClose} className="absolute inset-0 bg-ink/40 backdrop-blur-[2px]" />
      <div className="relative w-full max-w-xl overflow-hidden rounded-2xl border border-paper-line bg-card shadow-2xl">
        <div className="flex items-center gap-3 border-b border-paper-line px-4">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="shrink-0 text-paper-text-faint" aria-hidden="true">
            <circle cx="11" cy="11" r="7" />
            <path d="m20 20-3.5-3.5" />
          </svg>
          <input
            autoFocus
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setCursor(0);
            }}
            onKeyDown={onKeyDown}
            placeholder="Name, phone, booking ref, trip or screen"
            className="h-14 flex-1 bg-transparent text-[15px] text-paper-text outline-none placeholder:text-paper-text-faint"
            role="combobox"
            aria-expanded="true"
            aria-controls="palette-results"
            aria-activedescendant={results[active] ? `palette-${active}` : undefined}
          />
          {loading && <span className="h-3 w-3 animate-spin rounded-full border-2 border-accent border-t-transparent" aria-label="Searching" />}
          <kbd className="rounded-md border border-paper-line px-1.5 py-0.5 font-mono text-[10px] text-paper-text-faint">Esc</kbd>
        </div>

        <ul id="palette-results" role="listbox" className="max-h-[52vh] overflow-y-auto p-2">
          {results.length === 0 && (
            <li className="px-3 py-8 text-center text-[13px] text-paper-text-muted">
              {loading ? "Searching…" : `Nothing matches “${q}”`}
            </li>
          )}
          {results.map((item, index) => {
            const heading = item.kind !== lastKind ? item.kind : null;
            lastKind = item.kind;
            return (
              <li key={`${item.kind}:${item.id}`} role="presentation">
                {heading && (
                  <p className="px-3 pb-1 pt-2.5 font-mono text-[10px] uppercase tracking-[0.12em] text-paper-text-faint">
                    {heading === "Do" ? "Quick actions" : heading === "Go to" ? "Screens" : `${heading}s`}
                  </p>
                )}
                <button
                  type="button"
                  id={`palette-${index}`}
                  role="option"
                  aria-selected={index === active}
                  onMouseMove={() => setCursor(index)}
                  onClick={() => go(item)}
                  className={`flex w-full items-center justify-between gap-3 rounded-xl px-3 py-2.5 text-left ${
                    index === active ? "bg-accent-soft" : ""
                  }`}
                >
                  <span className="min-w-0">
                    <span className="block truncate text-[14px] font-semibold text-paper-text">{item.title}</span>
                    {item.detail && <span className="block truncate text-[12px] text-paper-text-muted">{item.detail}</span>}
                  </span>
                  {index === active && <span className="shrink-0 font-mono text-[10px] text-accent-deep">Enter ↵</span>}
                </button>
              </li>
            );
          })}
        </ul>
      </div>
    </div>
  );
}
