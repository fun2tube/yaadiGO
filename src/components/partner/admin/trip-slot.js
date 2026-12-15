"use client";

import { useState } from "react";
import EndAssignment from "@/components/partner/admin/end-assignment";
import { useAction } from "@/components/pulse/use-action";
import { Avatar, Badge, buttonClass, inputClass } from "@/components/pulse/ui";
import { COMMISSION_PRESETS, formatCommission, formatPercent } from "@/lib/partners/agents-shared";

const ROLE = { main: "Main agent", backup: "Backup" };

/**
 * One seat on a trip, main or backup. Empty: pick an approved partner.
 * Filled: see who holds it, move it to someone else, or end it.
 */
export default function TripSlot({ tripSlug, role, holder, agents, canWrite }) {
  const [mode, setMode] = useState(null);
  const [agentId, setAgentId] = useState("");
  const [rate, setRate] = useState(null);
  // YaadiGo's fee on this trip: a percentage, or a fixed amount per booking,
  // agreed with the agent who runs it.
  const [fixedOn, setFixedOn] = useState(false);
  const [fixed, setFixed] = useState("");
  const [reason, setReason] = useState("");
  const { run, error, pending } = useAction();

  const others = agents.filter((a) => a.id !== holder?.agentId);
  const chosen = agents.find((a) => a.id === agentId);
  const effectiveRate = rate ?? chosen?.commissionBps ?? null;

  function reset() {
    setMode(null);
    setAgentId("");
    setRate(null);
    setFixedOn(false);
    setFixed("");
    setReason("");
  }

  function submit(event) {
    event.preventDefault();
    const commissionFixed = fixedOn ? Number(fixed) : null;
    const body =
      mode === "assign"
        ? { action: "assign", tripSlug, role, agentId, commissionBps: effectiveRate, commissionFixed }
        : { action: "move", tripSlug, role, toAgentId: agentId, reason, commissionBps: effectiveRate, commissionFixed };
    run("/api/admin/partners/assignments", { body, then: reset });
  }

  if (mode) {
    return (
      <form onSubmit={submit} className="rise-in space-y-2.5 rounded-2xl bg-mist p-3">
        <p className="text-[12.5px] font-semibold text-graphite">
          {mode === "assign" ? `Choose the ${ROLE[role].toLowerCase()}` : `Move ${ROLE[role].toLowerCase()} to`}
        </p>
        <select
          value={agentId}
          onChange={(e) => {
            setAgentId(e.target.value);
            setRate(null);
          }}
          aria-label="Partner"
          className={`${inputClass} h-11 bg-mist-card`}
          required
        >
          <option value="">Pick an approved partner</option>
          {others.map((a) => (
            <option key={a.id} value={a.id}>
              {a.name}
              {a.city ? `, ${a.city}` : ""}
            </option>
          ))}
        </select>
        {chosen ? (
          <div className="flex gap-1.5" role="radiogroup" aria-label="Commission for this trip">
            {COMMISSION_PRESETS.map((p) => (
              <button
                key={p.bps}
                type="button"
                role="radio"
                aria-checked={!fixedOn && effectiveRate === p.bps}
                onClick={() => {
                  setRate(p.bps);
                  setFixedOn(false);
                }}
                className={`tap flex-1 rounded-xl py-2 text-[13px] font-semibold ring-1 ${
                  !fixedOn && effectiveRate === p.bps ? "bg-accent text-white ring-accent" : "bg-mist-card text-graphite ring-haze"
                }`}
              >
                {formatPercent(p.bps)}
              </button>
            ))}
            <button
              type="button"
              role="radio"
              aria-checked={fixedOn}
              onClick={() => setFixedOn(true)}
              className={`tap flex-1 rounded-xl py-2 text-[13px] font-semibold ring-1 ${
                fixedOn ? "bg-accent text-white ring-accent" : "bg-mist-card text-graphite ring-haze"
              }`}
            >
              ₹ fixed
            </button>
          </div>
        ) : null}
        {chosen && fixedOn ? (
          <label className="flex items-center gap-2 rounded-xl bg-mist-card px-3 ring-1 ring-haze">
            <span className="text-[13px] font-semibold text-graphite">₹</span>
            <input
              value={fixed}
              onChange={(e) => setFixed(e.target.value.replace(/\D/g, ""))}
              inputMode="numeric"
              placeholder="YaadiGo's fee"
              aria-label="Fixed fee per booking, in rupees"
              className="h-11 min-w-0 flex-1 bg-transparent text-[14px] text-graphite outline-none"
              required
            />
            <span className="text-[12px] text-graphite-mute">per booking</span>
          </label>
        ) : null}
        {mode === "move" ? (
          <input
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="Why it moves, kept in the history"
            aria-label="Reason"
            className={`${inputClass} h-11 bg-mist-card`}
          />
        ) : null}
        {error ? <p className="text-[12.5px] font-medium text-flare">{error}</p> : null}
        <div className="flex gap-2">
          <button type="button" onClick={reset} className={buttonClass("quiet", "sm")}>
            Cancel
          </button>
          <button
            type="submit"
            disabled={pending || !agentId || (mode === "move" && reason.trim().length < 3)}
            className={buttonClass("primary", "sm", "flex-1")}
          >
            {mode === "assign" ? "Give the trip" : "Move it"}
          </button>
        </div>
      </form>
    );
  }

  if (!holder) {
    return (
      <div className="flex items-center gap-3 rounded-2xl border border-dashed border-haze-strong px-3 py-2.5">
        <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-mist text-[18px] text-graphite-faint">+</span>
        <p className="min-w-0 flex-1 text-[13px] text-graphite-mute">No {ROLE[role].toLowerCase()}</p>
        {canWrite ? (
          <button type="button" disabled={agents.length === 0} onClick={() => setMode("assign")} className={buttonClass("quiet", "sm")}>
            Assign
          </button>
        ) : null}
      </div>
    );
  }

  return (
    <div className="rounded-2xl bg-mist px-3 py-2.5">
      <div className="flex items-center gap-3">
        <Avatar name={holder.businessName} size={36} className="rounded-xl" />
        <div className="min-w-0 flex-1">
          <p className="truncate text-[13.5px] font-semibold text-graphite">{holder.businessName}</p>
          <p className="text-[12px] text-graphite-mute">
            {ROLE[role]} · {formatCommission(holder)}
          </p>
        </div>
        <Badge tone={holder.status === "active" ? "good" : "warn"}>{holder.status === "active" ? "Live" : "Not accepted"}</Badge>
      </div>
      {canWrite ? (
        <div className="mt-1 flex items-center gap-4 pl-12">
          <button type="button" onClick={() => setMode("move")} className="mt-2 text-[12.5px] font-semibold text-iris">
            Move
          </button>
          <EndAssignment assignmentId={holder.id} />
        </div>
      ) : null}
    </div>
  );
}
