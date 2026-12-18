"use client";

import { useEffect, useMemo, useState } from "react";
import { LazyMotion, domMax, m, AnimatePresence, useReducedMotion } from "motion/react";
import PackageCard from "./package-card";
import { packages } from "@/lib/packages";
import { BUDGETS, DURATIONS, filterPackages, placeOf } from "@/lib/package-filters";

const SORTS = [
  { value: "featured", label: "Featured" },
  { value: "price-asc", label: "Price: low to high" },
  { value: "price-desc", label: "Price: high to low" },
];

export default function PackageListing({ destinations = packages }) {
  const PLACES = ["All", ...[...new Set(destinations.map(placeOf).filter(Boolean))].sort()];
  const THEMES = ["All", ...[...new Set(destinations.map((p) => p.theme).filter(Boolean))].sort()];
  const TAGS = ["All", ...new Set(destinations.flatMap((p) => p.idealFor ?? []))].sort();

  // The CSS layer already honours prefers-reduced-motion; the JS layer has to
  // be told. A duration of 0 keeps the layout bookkeeping (cards still end up
  // in the right place) while removing the travel that causes the problem.
  const reduced = useReducedMotion();

  const [where, setWhere] = useState("All");
  const [days, setDays] = useState("All");
  const [budget, setBudget] = useState("All");
  const [theme, setTheme] = useState("All");
  const [tag, setTag] = useState("All");
  const [sort, setSort] = useState("featured");

  // The homepage's place chips link here as ?where=Himachal Pradesh.
  useEffect(() => {
    const wanted = new URLSearchParams(window.location.search).get("where");
    if (!wanted) return;
    const t = setTimeout(() => {
      if (destinations.some((p) => placeOf(p) === wanted)) setWhere(wanted);
      document.getElementById("packages")?.scrollIntoView({ block: "start" });
    }, 0);
    return () => clearTimeout(t);
  }, [destinations]);

  const list = useMemo(() => {
    let out = filterPackages(destinations, { where, days, budget, theme, tag });
    if (sort === "price-asc") out = [...out].sort((a, b) => a.fromPrice - b.fromPrice);
    if (sort === "price-desc") out = [...out].sort((a, b) => b.fromPrice - a.fromPrice);
    return out;
  }, [destinations, where, days, budget, theme, tag, sort]);

  const reset = () => {
    setWhere("All");
    setDays("All");
    setBudget("All");
    setTheme("All");
    setTag("All");
  };

  const chip = (on) =>
    `shrink-0 rounded-full border px-3.5 py-1.5 text-[13px] font-semibold transition-all ${
      on ? "border-ink bg-ink text-ink-text" : "border-paper-line-strong text-paper-text-muted hover:border-ink/40 hover:text-paper-text"
    }`;
  const selectClass = "min-w-0 flex-1 rounded-lg border border-paper-line-strong bg-card px-3 py-2 text-[13px] text-paper-text sm:flex-none";

  return (
    <section id="packages" className="mx-auto max-w-6xl px-6 py-12 sm:px-10">
      <div data-reveal>
        <span className="eyebrow text-accent-deep">Start from a shape</span>
        <h2 className="mt-2 font-display text-[28px] font-bold tracking-tight text-paper-text sm:text-[36px]">
          {destinations.length} trips we plan around you
        </h2>
        <p className="mt-3 max-w-2xl text-[15px] leading-relaxed text-paper-text-muted">
          None of these is a fixed package. Each one is a starting shape with the places, the
          practical warnings and an indicative cost already worked out — you tell us what to change
          and we rebuild it around your dates.
        </p>
      </div>

      {/* Filters: two dropdowns and two chip rows that scroll sideways on a phone. */}
      <div className="mt-8 flex flex-col gap-3 border-b border-paper-line pb-6">
        <div className="flex flex-wrap items-center gap-2">
          <select aria-label="Where" value={where} onChange={(e) => setWhere(e.target.value)} className={selectClass}>
            {PLACES.map((p) => (
              <option key={p} value={p}>
                {p === "All" ? "Anywhere" : p}
              </option>
            ))}
          </select>
          {THEMES.length > 2 && (
            <select aria-label="Theme" value={theme} onChange={(e) => setTheme(e.target.value)} className={selectClass}>
              {THEMES.map((t) => (
                <option key={t} value={t}>
                  {t === "All" ? "Any theme" : t}
                </option>
              ))}
            </select>
          )}
          {TAGS.length > 2 && (
            <select aria-label="Good for" value={tag} onChange={(e) => setTag(e.target.value)} className={selectClass}>
              {TAGS.map((t) => (
                <option key={t} value={t}>
                  {t === "All" ? "Good for anyone" : t}
                </option>
              ))}
            </select>
          )}
          <select aria-label="Sort" value={sort} onChange={(e) => setSort(e.target.value)} className={`${selectClass} sm:ml-auto`}>
            {SORTS.map((s) => (
              <option key={s.value} value={s.value}>
                {s.label}
              </option>
            ))}
          </select>
        </div>

        <div className="-mx-1 flex items-center gap-2 overflow-x-auto px-1 pb-1">
          <span className="eyebrow w-[54px] shrink-0 text-paper-text-faint">Days</span>
          {[{ value: "All", label: "Any length" }, ...DURATIONS].map((d) => (
            <button key={d.value} type="button" onClick={() => setDays(d.value)} className={chip(days === d.value)}>
              {d.label}
            </button>
          ))}
        </div>

        <div className="-mx-1 flex items-center gap-2 overflow-x-auto px-1 pb-1">
          <span className="eyebrow w-[54px] shrink-0 text-paper-text-faint">Budget</span>
          {[{ value: "All", label: "Any budget" }, ...BUDGETS].map((b) => (
            <button key={b.value} type="button" onClick={() => setBudget(b.value)} className={chip(budget === b.value)}>
              {b.label}
            </button>
          ))}
        </div>
      </div>

      <p className="mt-4 font-mono text-[11px] text-paper-text-faint">
        {list.length} trip{list.length === 1 ? "" : "s"} · price per person, from
      </p>

      {list.length === 0 ? (
        <p className="mt-8 rounded-2xl border border-dashed border-paper-line-strong p-10 text-center text-[14px] text-paper-text-muted">
          Nothing matches those filters.{" "}
          <button
            type="button"
            onClick={reset}
            className="font-bold text-accent-deep underline"
          >
            Show everything
          </button>
        </p>
      ) : (
        /**
         * The filtered grid, animated.
         *
         * `layout` is the one thing CSS genuinely cannot do: when a filter
         * changes, every surviving card TRAVELS to its new position instead of
         * snapping there. That is not decoration — it is what makes the effect
         * of a filter legible, and it is the same mechanism the AI-driven
         * catalogue will need when Yaadi re-filters the page from chat.
         *
         * `m` + LazyMotion rather than the bare `motion` import: ~6KB instead
         * of the whole library, which matters because the audience is
         * mid-range Android and this site's argument is that it is faster than
         * its competitors.
         *
         * `domMax` rather than `domAnimation` because layout animation needs
         * it. Loaded here, on the page that uses it, not globally.
         */
        <LazyMotion features={domMax} strict>
          <m.div layout className="mt-4 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            <AnimatePresence mode="popLayout" initial={false}>
              {list.map((pkg, i) => (
                <m.div
                  key={pkg.slug}
                  layout
                  /**
                   * `initial={false}` is not a style choice, it is a
                   * correctness one.
                   *
                   * With `initial={{ opacity: 0 }}` motion writes
                   * `style="opacity:0"` into the SERVER-RENDERED html — so
                   * every card on the destinations page was invisible until
                   * hydration finished. On a mid-range Android on 3G that is a
                   * blank grid for a noticeable beat, and with JS blocked it is
                   * a blank grid permanently. The CSS `data-reveal` system
                   * explicitly handles that case; this undid it.
                   *
                   * So the entrance stays with CSS, where it degrades safely.
                   * motion keeps the two jobs CSS cannot do: cards TRAVELLING
                   * to new positions (`layout`) and leaving without the grid
                   * jumping (`exit`).
                   */
                  initial={false}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.96 }}
                  transition={{
                    // The house ease, imported rather than reinvented — this is
                    // `--ease-out-soft` from globals.css. One easing
                    // vocabulary, two implementations.
                    duration: reduced ? 0 : 0.42,
                    ease: [0.16, 1, 0.3, 1],
                  }}
                >
                  <PackageCard pkg={pkg} index={i} />
                </m.div>
              ))}
            </AnimatePresence>
          </m.div>
        </LazyMotion>
      )}
    </section>
  );
}
