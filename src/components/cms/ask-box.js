"use client";

import { useState } from "react";
import Link from "next/link";

/**
 * The "ask anything" box on the admin home. Questions go to /api/admin/ask,
 * which answers from the desk's own records; the answer and the records
 * behind it show right here, each one a link to open.
 */
export default function AskBox({ suggestions = [] }) {
  const [question, setQuestion] = useState("");
  const [result, setResult] = useState(null);
  const [busy, setBusy] = useState(false);

  async function ask(text) {
    const q = String(text ?? question).trim();
    if (!q) return;
    setQuestion(q);
    setBusy(true);
    try {
      const res = await fetch(`/api/admin/ask?q=${encodeURIComponent(q)}`);
      setResult(res.ok ? await res.json() : { answer: "That didn't go through. Try again.", rows: [] });
    } catch {
      setResult({ answer: "That didn't go through. Try again.", rows: [] });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          ask();
        }}
        className="flex items-center gap-2 rounded-2xl border border-paper-line-strong bg-card p-1.5 pl-4 shadow-sm focus-within:border-accent"
      >
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="shrink-0 text-accent" aria-hidden="true">
          <path d="M12 3l1.9 4.6L18.5 9l-4.6 1.9L12 15.5l-1.9-4.6L5.5 9l4.6-1.4z" />
          <path d="M19 15l.8 1.9 1.9.8-1.9.8L19 20.5l-.8-2-1.9-.8 1.9-.8z" />
        </svg>
        <input
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          placeholder="Ask anything, like “who hasn't paid yet?”"
          aria-label="Ask a question about your bookings, leads and trips"
          className="h-10 min-w-0 flex-1 bg-transparent text-[14.5px] text-paper-text outline-none placeholder:text-paper-text-faint"
        />
        <button
          type="submit"
          disabled={busy || !question.trim()}
          className="h-10 shrink-0 rounded-xl bg-accent px-4 text-[13px] font-semibold text-white transition-colors hover:bg-accent-deep disabled:opacity-40"
        >
          {busy ? "Checking…" : "Ask"}
        </button>
      </form>

      {!result && (
        <div className="mt-2.5 flex flex-wrap gap-1.5">
          {suggestions.map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => ask(s)}
              className="rounded-full border border-paper-line bg-card/70 px-3 py-1.5 text-[12.5px] font-medium text-paper-text-muted transition-colors hover:border-accent/40 hover:text-accent-deep"
            >
              {s}
            </button>
          ))}
        </div>
      )}

      {result && (
        <div className="mt-3 rounded-2xl border border-paper-line bg-card p-4" aria-live="polite">
          <div className="flex items-start justify-between gap-3">
            <p className="text-[14.5px] font-semibold leading-snug text-paper-text">{result.answer}</p>
            <button type="button" onClick={() => setResult(null)} className="shrink-0 text-[12px] font-semibold text-paper-text-faint hover:text-paper-text">
              Clear
            </button>
          </div>
          {result.rows?.length > 0 && (
            <ul className="mt-2.5 divide-y divide-paper-line">
              {result.rows.map((row) => (
                <li key={`${row.href}:${row.title}`}>
                  <Link href={row.href} className="flex items-baseline justify-between gap-3 py-2 hover:text-accent-deep">
                    <span className="truncate text-[13.5px] font-semibold text-paper-text">{row.title}</span>
                    <span className="truncate text-[12.5px] text-paper-text-muted">{row.detail}</span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
          {result.suggestions?.length > 0 && !result.understood && (
            <div className="mt-2.5 flex flex-wrap gap-1.5">
              {result.suggestions.map((s) => (
                <button key={s} type="button" onClick={() => ask(s)} className="rounded-full bg-paper px-3 py-1.5 text-[12.5px] font-medium text-paper-text-muted hover:text-accent-deep">
                  {s}
                </button>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
