"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { money } from "@/lib/crm/schema";

/** Send an online payment back through Razorpay. Asks for the amount and why, then for a second tap. */
export default function RefundButton({ paymentId, left, name, owed = 0, cancelled = false }) {
  const [open, setOpen] = useState(false);
  const [amount, setAmount] = useState(String(owed > 0 ? Math.min(owed, left) : left));
  const [cancel, setCancel] = useState(true);
  const [reason, setReason] = useState("");
  const [sure, setSure] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState("");
  const router = useRouter();
  const value = Number(amount) || 0;

  async function send(event) {
    event.preventDefault();
    if (!sure) {
      setSure(true);
      return;
    }
    setBusy(true);
    setError("");
    try {
      const res = await fetch("/api/admin/payments/refund", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ paymentId, amount: value, reason, cancel: cancel && !cancelled }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.message ?? "The refund was not sent.");
        setSure(false);
        return;
      }
      setDone(`${money(value)} is on its way back (${data.refund.id}).${data.cancelled && !cancelled ? " Booking cancelled, seats open again." : ""}`);
      setOpen(false);
      router.refresh();
    } catch {
      setError("No answer from the server. Check Razorpay before trying again, the refund may have gone.");
      setSure(false);
    } finally {
      setBusy(false);
    }
  }

  if (done) return <p className="text-[12px] font-semibold text-good">{done}</p>;
  if (!open) {
    return (
      <button type="button" onClick={() => setOpen(true)} className="min-h-9 rounded-lg border border-paper-line-strong px-3 text-[12px] font-bold text-paper-text">
        Refund
      </button>
    );
  }
  const field = "h-11 w-full rounded-xl border border-paper-line-strong bg-paper px-3 text-[14px] text-paper-text";
  return (
    <form onSubmit={send} className="mt-2 flex w-full flex-col gap-2 rounded-xl bg-paper-dim p-3">
      <label className="text-[12px] font-semibold text-paper-text-muted">
        Amount to send back, up to {money(left)}
        <input type="number" min="1" max={left} step="any" required value={amount} onChange={(e) => { setAmount(e.target.value); setSure(false); }} className={`mt-1 ${field}`} />
      </label>
      <label className="text-[12px] font-semibold text-paper-text-muted">
        Why
        <input required minLength={3} maxLength={300} value={reason} onChange={(e) => { setReason(e.target.value); setSure(false); }} placeholder="Trip cancelled by the customer" className={`mt-1 ${field}`} />
      </label>
      {!cancelled && (
        <label className="flex items-start gap-2.5 text-[12.5px] font-semibold text-paper-text">
          <input type="checkbox" checked={cancel} onChange={(e) => { setCancel(e.target.checked); setSure(false); }} className="mt-0.5 h-5 w-5 accent-[var(--color-accent)]" />
          Cancel the booking and free the seats
        </label>
      )}
      {sure && (
        <p className="text-[12.5px] font-semibold text-danger">
          This sends {money(value)} from YaadiGo&apos;s Razorpay account to {name || "the customer"}. {cancel && !cancelled ? "It also cancels the booking. " : ""}It can&apos;t be undone here.
        </p>
      )}
      {error && <p role="alert" className="text-[12.5px] font-semibold text-danger">{error}</p>}
      <div className="flex gap-2">
        <button type="submit" disabled={busy} className="h-11 flex-1 rounded-xl bg-accent px-3 text-[13.5px] font-bold text-white disabled:opacity-50">
          {busy ? "Sending…" : sure ? `Yes, send ${money(value)}` : "Refund through Razorpay"}
        </button>
        <button type="button" onClick={() => { setOpen(false); setSure(false); }} className="h-11 rounded-xl border border-paper-line-strong px-4 text-[13.5px] font-semibold text-paper-text-muted">
          Cancel
        </button>
      </div>
    </form>
  );
}
