"use client";

import { useState } from "react";
import { useAction } from "@/components/pulse/use-action";
import { buttonClass, inputClass } from "@/components/pulse/ui";
import { COMMISSION_PRESETS } from "@/lib/partners/agents-shared";

/**
 * The decisions on a partner: approve (with their rate), change the rate,
 * suspend or remove. Suspending and removing always ask for a reason, which
 * the agent sees on their home screen.
 */
export default function PartnerStanding({ agent, kycComplete }) {
  const [rate, setRate] = useState(agent.commissionBps);
  const [mode, setMode] = useState(null);
  const [reason, setReason] = useState("");
  const { run, error, pending } = useAction();
  const post = (body) => run(`/api/admin/partners/${agent.id}`, { body, then: () => setMode(null) });

  const canApprove = agent.status === "applied" || agent.status === "suspended";

  return (
    <section className="mt-3 rounded-3xl bg-mist-card p-4 ring-1 ring-haze sm:p-5">
      <p className="text-[12px] font-semibold uppercase tracking-[0.1em] text-graphite-faint">Commission</p>
      <div className="mt-2 grid grid-cols-3 gap-2" role="radiogroup" aria-label="Commission">
        {COMMISSION_PRESETS.map((preset) => {
          const on = rate === preset.bps;
          const [pct, ...rest] = preset.label.split(" ");
          return (
            <button
              key={preset.bps}
              type="button"
              role="radio"
              aria-checked={on}
              onClick={() => setRate(preset.bps)}
              className={`tap rounded-2xl px-2 py-2.5 text-left ring-1 ${on ? "bg-night text-night-text ring-night" : "bg-mist text-graphite ring-haze"}`}
            >
              <span className="block font-grotesk text-[18px] font-bold">{pct}</span>
              <span className={`block text-[11.5px] ${on ? "text-lime" : "text-graphite-mute"}`}>{rest.join(" ")}</span>
            </button>
          );
        })}
      </div>

      {mode === "suspend" || mode === "remove" ? (
        <div className="mt-4 space-y-2">
          <input
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder={mode === "suspend" ? "Why, shown to the agent" : "Why, kept in the history"}
            aria-label="Reason"
            className={inputClass}
            autoFocus
          />
          <div className="flex gap-2">
            <button type="button" onClick={() => setMode(null)} className={buttonClass("quiet", "md")}>
              Cancel
            </button>
            <button
              type="button"
              disabled={pending || reason.trim().length < 3}
              onClick={() => post({ action: mode, reason })}
              className={buttonClass("danger", "md", "flex-1")}
            >
              {mode === "suspend" ? "Suspend partner" : "Remove partner"}
            </button>
          </div>
        </div>
      ) : (
        <div className="mt-4 flex flex-wrap gap-2">
          {canApprove ? (
            <button
              type="button"
              disabled={pending || !kycComplete}
              onClick={() => post({ action: "approve", commissionBps: rate })}
              className={buttonClass("lime", "md", "flex-1")}
              title={kycComplete ? undefined : "Check every required paper first"}
            >
              {agent.status === "suspended" ? "Reinstate" : "Approve partner"}
            </button>
          ) : rate !== agent.commissionBps ? (
            <button type="button" disabled={pending} onClick={() => post({ action: "commission", commissionBps: rate })} className={buttonClass("primary", "md", "flex-1")}>
              Save commission
            </button>
          ) : null}
          {agent.status === "approved" ? (
            <button type="button" onClick={() => setMode("suspend")} className={buttonClass("quiet", "md")}>
              Suspend
            </button>
          ) : null}
          <button
            type="button"
            onClick={() => setMode("remove")}
            disabled={agent.liveTrips > 0}
            title={agent.liveTrips > 0 ? "End or move their trips first" : undefined}
            className={buttonClass("quiet", "md", "text-flare")}
          >
            Remove
          </button>
        </div>
      )}
      {canApprove && !kycComplete ? (
        <p className="mt-2.5 text-[12.5px] text-graphite-mute">Check every required paper below before approving.</p>
      ) : null}
      {error ? <p className="mt-2 text-[13px] font-medium text-flare">{error}</p> : null}
    </section>
  );
}
