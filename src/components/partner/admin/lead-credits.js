"use client";

import { useState } from "react";
import { useAction } from "@/components/pulse/use-action";
import { buttonClass, inputClass } from "@/components/pulse/ui";

const KIND = { topup: "Paid", bonus: "Bonus", purchase: "Lead bought", creditback: "Credited back", adjustment: "Adjustment" };

/**
 * An agent's lead credits on the staff side: the balance, the last entries,
 * and recording a top-up the agent paid for by bank or UPI. One credit is
 * one rupee.
 */
export default function LeadCredits({ agentId, balance, entries, canWrite }) {
  const [open, setOpen] = useState(false);
  const [paid, setPaid] = useState("");
  const [bonus, setBonus] = useState("");
  const [reference, setReference] = useState("");
  const { run, error, pending } = useAction();

  async function save() {
    const done = await run(`/api/admin/partners/${agentId}/credits`, { body: { paid, bonus, reference } });
    if (done) {
      setOpen(false);
      setPaid("");
      setBonus("");
      setReference("");
    }
  }

  return (
    <div className="rounded-3xl bg-mist-card p-4 ring-1 ring-haze">
      <div className="flex items-center justify-between gap-3">
        <div>
          <p className="text-[12px] text-graphite-mute">Lead credits</p>
          <p className="font-grotesk text-[22px] font-bold tabular-nums">{balance}</p>
        </div>
        {canWrite && !open ? (
          <button type="button" onClick={() => setOpen(true)} className={buttonClass("quiet", "sm")}>
            Add credits
          </button>
        ) : null}
      </div>

      {open ? (
        <div className="mt-3 space-y-2">
          <div className="grid grid-cols-2 gap-2">
            <input value={paid} onChange={(e) => setPaid(e.target.value)} inputMode="numeric" placeholder="Rupees paid" aria-label="Rupees paid" className={`${inputClass} h-10`} />
            <input value={bonus} onChange={(e) => setBonus(e.target.value)} inputMode="numeric" placeholder="Bonus credits (optional)" aria-label="Bonus credits" className={`${inputClass} h-10`} />
          </div>
          <input value={reference} onChange={(e) => setReference(e.target.value)} placeholder="UTR or UPI reference" aria-label="Payment reference" className={`${inputClass} h-10`} />
          <div className="flex gap-2">
            <button type="button" onClick={() => setOpen(false)} className={buttonClass("quiet", "sm")}>
              Cancel
            </button>
            <button type="button" disabled={pending || !paid || reference.trim().length < 4} onClick={save} className={buttonClass("primary", "sm", "flex-1")}>
              {pending ? "Saving…" : `Add ${(Number(paid) || 0) + (Number(bonus) || 0)} credits`}
            </button>
          </div>
          {error ? <p className="text-[12.5px] text-flare">{error}</p> : null}
        </div>
      ) : null}

      {entries.length > 0 ? (
        <ul className="mt-3 space-y-1 text-[12.5px]">
          {entries.slice(0, 8).map((e) => (
            <li key={e.id} className="flex justify-between gap-3">
              <span className="truncate text-graphite-mute">
                {KIND[e.kind] ?? e.kind}
                {e.note ? ` · ${e.note}` : e.reference ? ` · ${e.reference}` : ""}
              </span>
              <span className={`tabular-nums ${e.credits < 0 ? "text-graphite" : "text-good"}`}>
                {e.credits > 0 ? "+" : ""}
                {e.credits}
              </span>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
