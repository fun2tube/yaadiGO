"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

const money = (n) => `₹${Number(n || 0).toLocaleString("en-IN")}`;

/** The traveller asks to cancel. Says what the policy gives back before they send it. */
export default function CancelTrip({ token, paid, refund, share, before, charge, agentName }) {
  const [open, setOpen] = useState(false);
  const [phone, setPhone] = useState("");
  const [reason, setReason] = useState("");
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
        body: JSON.stringify({ token, phone, reason }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) return router.refresh();
      setError(data.message ?? "It was not sent. Try again.");
    } catch {
      setError("No answer from the server. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  }

  if (!open) {
    return (
      <button type="button" onClick={() => setOpen(true)} className="mt-4 min-h-11 text-[13.5px] font-semibold text-danger underline underline-offset-4">
        Ask to cancel this booking
      </button>
    );
  }
  const field = "mt-1 h-12 w-full rounded-xl border border-paper-line-strong bg-paper px-3.5 text-[15px] text-paper-text outline-none focus:border-accent";
  return (
    <form onSubmit={send} className="mt-4 rounded-2xl border border-paper-line-strong bg-card p-4">
      <h3 className="text-[15px] font-bold text-paper-text">Ask to cancel this booking</h3>
      <p className="mt-1.5 text-[13.5px] leading-relaxed text-paper-text">
        You paid {money(paid)}. {refund > 0
          ? <>If you ask today, the policy gives back <strong>{money(refund)}</strong>: {Math.round(share * 100)}% of what you paid{charge > 0 ? ` (${money(before)}), less the payment company's charge of ${money(charge)}` : ""}.</>
          : <>Under the policy for this date, <strong>nothing comes back</strong> now.</>}
      </p>
      {agentName && <p className="mt-1.5 text-[12.5px] leading-relaxed text-paper-text-muted">Anything you paid to {agentName} directly is refunded by them.</p>}
      <p className="mt-1.5 text-[12.5px] leading-relaxed text-paper-text-muted">We check every request and reply. Your booking stays until then.</p>
      <label className="mt-3 block text-[12.5px] font-semibold text-paper-text-muted">
        Why do you want to cancel?
        <input required minLength={3} maxLength={300} value={reason} onChange={(e) => setReason(e.target.value)} className={field} />
      </label>
      <label className="mt-3 block text-[12.5px] font-semibold text-paper-text-muted">
        Mobile number on this booking
        <input required type="tel" inputMode="numeric" autoComplete="tel" value={phone} onChange={(e) => setPhone(e.target.value)} className={field} />
      </label>
      {error && <p role="alert" className="mt-2 text-[13px] font-semibold text-danger">{error}</p>}
      <div className="mt-3 flex gap-2">
        <button type="button" onClick={() => setOpen(false)} className="h-12 flex-1 rounded-xl bg-accent px-3 text-[14px] font-bold text-white">Keep my booking</button>
        <button type="submit" disabled={busy} className="h-12 flex-1 rounded-xl border border-danger px-3 text-[14px] font-bold text-danger disabled:opacity-50">{busy ? "Sending…" : "Send request"}</button>
      </div>
    </form>
  );
}
