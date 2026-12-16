"use client";

import { useState } from "react";
import { useAction } from "@/components/pulse/use-action";
import { buttonClass, inputClass } from "@/components/pulse/ui";

const KIND = { topup: "Paid", bonus: "Bonus", purchase: "Lead bought", creditback: "Credited back", adjustment: "Adjustment" };

/**
 * An agent's lead credits on the staff side: the balance, the last entries,
 * and recording a lead pack the agent paid for by bank or UPI. A pack's
 * price comes from Lead settings; "Other" records credits at a price agreed
 * outside the packs.
 */
export default function LeadCredits({ agentId, balance, entries, packs = [], canWrite }) {
  const [open, setOpen] = useState(false);
  const priced = packs.filter((p) => p.price);
  const [pack, setPack] = useState(priced[0] ? String(priced[0].leads) : "other");
  const [credits, setCredits] = useState("");
  const [paid, setPaid] = useState("");
  const [bonus, setBonus] = useState("");
  const [reference, setReference] = useState("");
  const { run, error, pending } = useAction();

  async function save() {
    const body = pack === "other" ? { credits, paid, bonus, reference } : { pack: Number(pack), paid, bonus, reference };
    const done = await run(`/api/admin/partners/${agentId}/credits`, { body });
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
          <p className="text-[12px] text-graphite-mute">Lead credits (1 credit buys 1 lead unless priced otherwise)</p>
          <p className="font-grotesk text-[22px] font-bold tabular-nums">{balance}</p>
        </div>
        {canWrite && !open ? (
          <button type="button" onClick={() => setOpen(true)} className={buttonClass("quiet", "sm")}>
            Add a lead pack
          </button>
        ) : null}
      </div>

      {open ? (
        <div className="mt-3 space-y-2">
          <div className="flex flex-wrap gap-1.5">
            {packs.map((p) => (
              <button
                key={p.leads}
                type="button"
                disabled={!p.price}
                onClick={() => {
                  setPack(String(p.leads));
                  setPaid("");
                }}
                className={`rounded-full px-3 py-1.5 text-[12.5px] font-semibold disabled:opacity-40 ${pack === String(p.leads) ? "bg-graphite text-white" : "ring-1 ring-haze"}`}
              >
                {p.leads} leads{p.price ? ` · ₹${p.price.toLocaleString("en-IN")}` : " · no price set"}
              </button>
            ))}
            <button
              type="button"
              onClick={() => setPack("other")}
              className={`rounded-full px-3 py-1.5 text-[12.5px] font-semibold ${pack === "other" ? "bg-graphite text-white" : "ring-1 ring-haze"}`}
            >
              Other
            </button>
          </div>
          {pack === "other" ? (
            <input value={credits} onChange={(e) => setCredits(e.target.value)} inputMode="numeric" placeholder="Credits" aria-label="Credits" className={`${inputClass} h-10`} />
          ) : null}
          <div className="grid grid-cols-2 gap-2">
            <input
              value={paid}
              onChange={(e) => setPaid(e.target.value)}
              inputMode="numeric"
              placeholder={pack === "other" ? "Rupees paid" : `₹${packs.find((p) => String(p.leads) === pack)?.price ?? ""} (pack price)`}
              aria-label="Rupees paid"
              className={`${inputClass} h-10`}
            />
            <input value={bonus} onChange={(e) => setBonus(e.target.value)} inputMode="numeric" placeholder="Bonus credits (optional)" aria-label="Bonus credits" className={`${inputClass} h-10`} />
          </div>
          <input value={reference} onChange={(e) => setReference(e.target.value)} placeholder="UTR or UPI reference" aria-label="Payment reference" className={`${inputClass} h-10`} />
          <div className="flex gap-2">
            <button type="button" onClick={() => setOpen(false)} className={buttonClass("quiet", "sm")}>
              Cancel
            </button>
            <button
              type="button"
              disabled={pending || reference.trim().length < 4 || (pack === "other" && (!credits || !paid))}
              onClick={save}
              className={buttonClass("primary", "sm", "flex-1")}
            >
              {pending ? "Saving…" : `Add ${(pack === "other" ? Number(credits) || 0 : Number(pack)) + (Number(bonus) || 0)} credits`}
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
