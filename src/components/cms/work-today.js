"use client";

import { useSyncExternalStore } from "react";
import Link from "next/link";
import AssistantButton from "@/components/cms/assistant-button";

const KEY = "yaadigo-work-today";
const CHANGED = "yaadigo:work-today";

function subscribe(callback) {
  window.addEventListener(CHANGED, callback);
  return () => window.removeEventListener(CHANGED, callback);
}
const read = () => {
  try { return localStorage.getItem(KEY); } catch { return null; }
};

/**
 * The first thing on the home screen each day: how much work there is, and
 * one button to have it planned. Bright until it is opened that day, quiet
 * after. The counts are plain records; the AI runs only when the button is
 * pressed, so nobody's morning costs anything until they ask.
 */
export default function WorkToday({ today, counts, team }) {
  const seen = useSyncExternalStore(subscribe, read, () => null) === today;
  const markSeen = () => {
    try { localStorage.setItem(KEY, today); } catch { /* private mode: it just stays bright */ }
    window.dispatchEvent(new Event(CHANGED));
  };

  return (
    <section
      aria-labelledby="work-today"
      className={`rounded-2xl px-4 py-4 sm:px-5 ${seen ? "border border-paper-line bg-card" : "bg-accent-deep text-ink-text"}`}
    >
      <h2 id="work-today" className={`font-display text-[17px] font-bold ${seen ? "text-paper-text" : ""}`}>
        {team ? "The team's work today" : "Your work today"}
      </h2>
      <ul className="mt-2.5 grid grid-cols-2 gap-x-4 gap-y-2 sm:grid-cols-4">
        {counts.map((c) => (
          <li key={c.label}>
            <Link href={c.href} className="block">
              <span className="block font-display text-[22px] font-semibold leading-tight tabular-nums">{c.value}</span>
              <span className={`block text-[12px] ${seen ? "text-paper-text-muted" : "text-ink-text-muted"}`}>{c.label}</span>
            </Link>
          </li>
        ))}
      </ul>
      <AssistantButton
        ask={team ? "What does the team need to do today, and what needs my attention first?" : "What is my work today, and who should I call first?"}
        onOpen={markSeen}
        className={`mt-3.5 h-10 rounded-full px-4 text-[13px] font-semibold ${seen ? "border border-paper-line-strong text-accent" : "bg-lime text-accent-deep"}`}
      >
        {team ? "What needs my attention?" : "Plan my day"}
      </AssistantButton>
    </section>
  );
}
