"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

const field = "h-10 w-full rounded-lg border border-paper-line bg-card px-3 text-[14px] text-paper-text focus:border-accent focus:outline-none";

/**
 * Pack prices and the market's rules. Every number here is YaadiGo's to set;
 * the defaults (3 buyers, 48 hours, 1 credit a lead, checked leads only) are
 * the plan's and show until someone saves.
 */
export default function LeadSettingsForm({ initial, canWrite }) {
  const router = useRouter();
  const [packs, setPacks] = useState(initial.packs.map((p) => ({ leads: p.leads, price: p.price ? String(p.price) : "" })));
  const [creditsPerLead, setCreditsPerLead] = useState(String(initial.creditsPerLead));
  const [maxBuyers, setMaxBuyers] = useState(String(initial.maxBuyers));
  const [badLeadHours, setBadLeadHours] = useState(String(initial.badLeadHours));
  const [verifyRequired, setVerifyRequired] = useState(initial.verifyRequired);
  const [sellCorporate, setSellCorporate] = useState(initial.sellCorporate);
  const [state, setState] = useState({ busy: false, error: null, saved: false });

  async function save(event) {
    event.preventDefault();
    setState({ busy: true, error: null, saved: false });
    try {
      const res = await fetch("/api/admin/lead-settings", {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          packs: packs.map((p) => ({ leads: p.leads, price: p.price === "" ? null : Number(p.price) })),
          creditsPerLead: Number(creditsPerLead),
          maxBuyers: Number(maxBuyers),
          badLeadHours: Number(badLeadHours),
          verifyRequired,
          sellCorporate,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.message ?? "That didn't save. Try again.");
      setState({ busy: false, error: null, saved: true });
      router.refresh();
    } catch (e) {
      setState({ busy: false, error: e.message, saved: false });
    }
  }

  const label = "text-[12px] font-medium text-paper-text-muted";
  return (
    <form onSubmit={save} className="flex flex-col gap-6">
      <section className="rounded-2xl border border-paper-line bg-card p-4">
        <h2 className="text-[14px] font-semibold text-paper-text">Lead packs</h2>
        <p className="mt-0.5 text-[12.5px] text-paper-text-muted">What an agent pays for each pack, in rupees. Leave empty to keep a pack off sale.</p>
        <div className="mt-3 grid grid-cols-3 gap-2">
          {packs.map((p, i) => (
            <label key={p.leads} className="flex flex-col gap-1">
              <span className={label}>{p.leads} leads</span>
              <input
                className={field}
                inputMode="numeric"
                disabled={!canWrite}
                placeholder="₹ price"
                value={p.price}
                onChange={(e) => setPacks(packs.map((x, j) => (j === i ? { ...x, price: e.target.value.replace(/\D/g, "") } : x)))}
              />
              {p.price ? (
                <span className="text-[11.5px] text-paper-text-faint">₹{Math.round(Number(p.price) / p.leads).toLocaleString("en-IN")} a lead</span>
              ) : null}
            </label>
          ))}
        </div>
      </section>

      <section className="grid grid-cols-1 gap-3 rounded-2xl border border-paper-line bg-card p-4 sm:grid-cols-3">
        <label className="flex flex-col gap-1">
          <span className={label}>Credits one lead costs</span>
          <input className={field} inputMode="numeric" disabled={!canWrite} value={creditsPerLead} onChange={(e) => setCreditsPerLead(e.target.value.replace(/\D/g, ""))} />
        </label>
        <label className="flex flex-col gap-1">
          <span className={label}>Agents who can buy one lead</span>
          <select className={field} disabled={!canWrite} value={maxBuyers} onChange={(e) => setMaxBuyers(e.target.value)}>
            {[1, 2, 3, 4, 5].map((n) => (
              <option key={n} value={n}>
                {n === 1 ? "1 (exclusive)" : n}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1">
          <span className={label}>Hours to report a bad lead</span>
          <input className={field} inputMode="numeric" disabled={!canWrite} value={badLeadHours} onChange={(e) => setBadLeadHours(e.target.value.replace(/\D/g, ""))} />
        </label>
        <p className="text-[12px] text-paper-text-faint sm:col-span-3">
          A bad lead (wrong number, already booked, already theirs) reported in time gets its credit back at once, so the agent can pick another lead in its place.
        </p>
        <label className="flex items-center gap-2 text-[13px] text-paper-text sm:col-span-3">
          <input type="checkbox" disabled={!canWrite} checked={verifyRequired} onChange={(e) => setVerifyRequired(e.target.checked)} />
          Only sell leads someone has checked by WhatsApp or call
        </label>
        <label className="flex items-center gap-2 text-[13px] text-paper-text sm:col-span-3">
          <input type="checkbox" disabled={!canWrite} checked={sellCorporate} onChange={(e) => setSellCorporate(e.target.checked)} />
          Let corporate enquiries (offsites, MICE, travel desk) go to agents too
        </label>
      </section>

      {canWrite && (
        <div className="flex items-center gap-3">
          <button type="submit" disabled={state.busy} className="tap h-10 rounded-full bg-accent px-5 text-[14px] font-semibold text-white disabled:opacity-60">
            {state.busy ? "Saving…" : "Save"}
          </button>
          {state.saved && <span className="text-[13px] text-accent-deep">Saved</span>}
          {state.error && <span className="text-[13px] text-danger">{state.error}</span>}
        </div>
      )}
    </form>
  );
}
