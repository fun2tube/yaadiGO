"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

const REASONS = [
  "Prices look high for this trip",
  "Dates clash with another departure",
  "Booking amount is too high",
  "Pick a different policy",
];

/** Approve a departure change, or send it back with a reason. */
export default function ReviewActions({ changeId, label }) {
  const router = useRouter();
  const [mode, setMode] = useState("idle"); // idle | returning | busy | done
  const [note, setNote] = useState("");
  const [error, setError] = useState(null);
  const [done, setDone] = useState(null);

  async function send(body) {
    setMode("busy");
    setError(null);
    try {
      const res = await fetch(`/api/admin/partners/changes/${changeId}`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.message ?? "That didn't go through. Try again.");
      setDone(body.action === "approve" ? "Approved and live" : "Sent back to the agent");
      setMode("done");
      router.refresh();
    } catch (e) {
      setError(e.message);
      setMode(body.action === "return" ? "returning" : "idle");
    }
  }

  if (mode === "done") return <p className="text-[12.5px] font-semibold text-good">{done}</p>;

  if (mode === "returning" || (mode === "busy" && note)) {
    return (
      <div className="flex flex-col gap-2">
        <div className="flex flex-wrap gap-1.5">
          {REASONS.map((r) => (
            <button
              key={r}
              type="button"
              onClick={() => setNote(r)}
              className={`rounded-full border px-2.5 py-1 text-[11.5px] transition-colors ${note === r ? "border-accent bg-accent-soft text-accent-deep" : "border-paper-line text-paper-text-muted hover:border-accent/50"}`}
            >
              {r}
            </button>
          ))}
        </div>
        <textarea
          value={note}
          onChange={(e) => setNote(e.target.value)}
          rows={2}
          maxLength={500}
          placeholder="What should the agent change?"
          aria-label={`Reason for sending back ${label}`}
          className="w-full resize-none rounded-lg border border-paper-line bg-card px-3 py-2 text-[13px] text-paper-text outline-none placeholder:text-paper-text-faint focus:border-accent/60"
        />
        {error && <p className="text-[12px] font-medium text-flare">{error}</p>}
        <div className="flex gap-2">
          <button
            type="button"
            disabled={mode === "busy" || note.trim().length < 3}
            onClick={() => send({ action: "return", note })}
            className="h-8 rounded-full bg-accent px-3.5 text-[12px] font-semibold text-white hover:bg-accent-deep disabled:opacity-40"
          >
            {mode === "busy" ? "Sending…" : "Send back"}
          </button>
          <button type="button" onClick={() => setMode("idle")} className="h-8 px-2 text-[12px] font-medium text-paper-text-faint hover:text-paper-text">
            Cancel
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col items-end gap-1.5">
      <div className="flex gap-2">
        <button
          type="button"
          onClick={() => setMode("returning")}
          className="h-8 rounded-full border border-paper-line px-3.5 text-[12px] font-semibold text-paper-text-muted hover:border-paper-line-strong hover:text-paper-text"
        >
          Send back
        </button>
        <button
          type="button"
          disabled={mode === "busy"}
          onClick={() => send({ action: "approve" })}
          className="h-8 rounded-full bg-accent px-4 text-[12px] font-semibold text-white hover:bg-accent-deep disabled:opacity-50"
        >
          {mode === "busy" ? "Approving…" : "Approve"}
        </button>
      </div>
      {error && <p className="max-w-xs text-right text-[12px] font-medium text-flare">{error}</p>}
    </div>
  );
}
