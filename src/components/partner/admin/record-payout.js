"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

const todayIst = () => new Date(Date.now() + 5.5 * 3_600_000).toISOString().slice(0, 10);

/**
 * Mark one part of a payout settled, once staff have paid it from the bank. The amount starts
 * at what is owed on that part; the UTR is what the agent matches it with.
 */
export default function RecordPayout({ agentId, tripSlug, departureId, tranche, owed, label }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [amount, setAmount] = useState(String(owed / 100));
  const [reference, setReference] = useState("");
  const [paidOn, setPaidOn] = useState(todayIst);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="tap col-span-2 inline-flex h-8 items-center justify-self-start rounded-full border border-paper-line px-3 text-[12px] font-semibold text-accent hover:border-accent sm:col-span-1 sm:justify-self-end"
      >
        Mark settled
      </button>
    );
  }

  async function save(event) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/admin/partners/payouts", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ agentId, tripSlug, departureId, tranche, amount: Number(amount), reference, paidOn, note }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.message ?? "That didn't save. Try again.");
      setOpen(false);
      setReference("");
      setNote("");
      router.refresh();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  const field = "h-9 rounded-lg border border-paper-line bg-card px-2.5 text-[13px] text-paper-text focus:border-accent focus:outline-none";
  return (
    <form onSubmit={save} className="col-span-full flex flex-col gap-2 rounded-xl bg-paper-dim p-3" aria-label={`Mark settled: ${label}`}>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-[110px_1fr_140px]">
        <label className="flex flex-col gap-1 text-[11px] font-medium text-paper-text-faint">
          Amount ₹
          <input className={field} inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} required />
        </label>
        <label className="col-span-2 flex flex-col gap-1 text-[11px] font-medium text-paper-text-faint sm:col-span-1">
          Bank reference (UTR)
          <input className={field} value={reference} onChange={(e) => setReference(e.target.value)} required minLength={4} maxLength={80} />
        </label>
        <label className="flex flex-col gap-1 text-[11px] font-medium text-paper-text-faint">
          Sent on
          <input className={field} type="date" value={paidOn} max={todayIst()} onChange={(e) => setPaidOn(e.target.value)} required />
        </label>
      </div>
      <label className="flex flex-col gap-1 text-[11px] font-medium text-paper-text-faint">
        Note (optional)
        <input className={field} value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} placeholder="e.g. NEFT from HDFC current account" />
      </label>
      {error && <p className="text-[12px] text-danger">{error}</p>}
      <div className="flex items-center gap-2">
        <button type="submit" disabled={busy} className="tap h-8 rounded-full bg-accent px-3.5 text-[12px] font-semibold text-white disabled:opacity-60">
          {busy ? "Saving…" : "Mark settled"}
        </button>
        <button type="button" onClick={() => setOpen(false)} className="h-8 px-2 text-[12px] font-medium text-paper-text-muted">
          Cancel
        </button>
        <span className="ml-auto text-[11px] text-paper-text-faint">Only records it. Pay from the bank first.</span>
      </div>
    </form>
  );
}
