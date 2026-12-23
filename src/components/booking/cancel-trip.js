"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

const money = (n) => `₹${Number(n || 0).toLocaleString("en-IN")}`;

/** The traveller cancels their own booking. Says what comes back before they press. */
export default function CancelTrip({ token, paid, refund: quoted, agentName }) {
  const [open, setOpen] = useState(false);
  const [phone, setPhone] = useState("");
  const [refund, setRefund] = useState(quoted);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const router = useRouter();

  async function send(event) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const res = await fetch("/api/book/cancel", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token, phone, refund }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) return router.refresh();
      if (data.refund != null) setRefund(data.refund);
      setError(data.message ?? "It was not cancelled. Try again.");
    } catch {
      setError("No answer from the server. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  }

  if (!open) {
    return (
      <button type="button" onClick={() => setOpen(true)} className="mt-4 min-h-11 text-[13.5px] font-semibold text-danger underline underline-offset-4">
        Cancel this booking
      </button>
    );
  }
  return (
    <form onSubmit={send} className="mt-4 rounded-2xl border border-paper-line-strong bg-card p-4">
      <h3 className="text-[15px] font-bold text-paper-text">Cancel this booking?</h3>
      <p className="mt-1.5 text-[13.5px] leading-relaxed text-paper-text">
        You paid {money(paid)}. {refund > 0 ? <>If you cancel today, <strong>{money(refund)}</strong> comes back to the account you paid from.</> : <><strong>Nothing comes back</strong> if you cancel now, under the policy for this date.</>}
      </p>
      {agentName && <p className="mt-1.5 text-[12.5px] leading-relaxed text-paper-text-muted">Anything you paid to {agentName} directly is refunded by them.</p>}
      <p className="mt-1.5 text-[12.5px] leading-relaxed text-paper-text-muted">Your seats go back on sale at once. This can&apos;t be undone.</p>
      <label className="mt-3 block text-[12.5px] font-semibold text-paper-text-muted">
        Mobile number on this booking
        <input required type="tel" inputMode="numeric" autoComplete="tel" value={phone} onChange={(e) => setPhone(e.target.value)} className="mt-1 h-12 w-full rounded-xl border border-paper-line-strong bg-paper px-3.5 text-[15px] text-paper-text outline-none focus:border-accent" />
      </label>
      {error && <p role="alert" className="mt-2 text-[13px] font-semibold text-danger">{error}</p>}
      <div className="mt-3 flex gap-2">
        <button type="button" onClick={() => setOpen(false)} className="h-12 flex-1 rounded-xl bg-accent px-3 text-[14px] font-bold text-white">Keep my booking</button>
        <button type="submit" disabled={busy} className="h-12 flex-1 rounded-xl border border-danger px-3 text-[14px] font-bold text-danger disabled:opacity-50">{busy ? "Cancelling…" : "Yes, cancel"}</button>
      </div>
    </form>
  );
}
