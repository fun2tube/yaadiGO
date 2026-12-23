"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { money } from "@/lib/crm/schema";

/** Cancel a booking from the desk: who cancelled, what goes back, and why. */
export default function CancelBooking({ bookingId, paid, policyRefund, days }) {
  const [open, setOpen] = useState(false);
  const [by, setBy] = useState("customer");
  const [refund, setRefund] = useState(String(policyRefund ?? ""));
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const router = useRouter();

  const choose = (value) => {
    setBy(value);
    // We called it off: everything they paid goes back.
    setRefund(String(value === "yaadigo" ? paid : (policyRefund ?? "")));
  };

  async function send(event) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const res = await fetch("/api/admin/bookings/cancel", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ bookingId, by, refund: paid > 0 ? Number(refund) : 0, reason }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) return setError(data.message ?? "It was not cancelled.");
      setOpen(false);
      router.refresh();
    } catch {
      setError("No answer from the server. Reload to see if it was cancelled.");
    } finally {
      setBusy(false);
    }
  }

  if (!open) {
    return (
      <button type="button" onClick={() => setOpen(true)} className="min-h-11 w-full rounded-xl border border-danger/50 px-4 text-[13.5px] font-bold text-danger">
        Cancel this booking
      </button>
    );
  }
  const field = "mt-1 h-11 w-full rounded-xl border border-paper-line-strong bg-paper px-3 text-[14px] text-paper-text";
  const pick = (on) => `min-h-11 flex-1 rounded-xl border px-3 text-[13px] font-bold ${on ? "border-ink bg-ink text-ink-text" : "border-paper-line-strong text-paper-text-muted"}`;
  return (
    <form onSubmit={send} className="flex flex-col gap-3 rounded-2xl border border-danger/40 bg-card p-4">
      <h3 className="text-[14px] font-bold text-paper-text">Cancel this booking</h3>
      <div className="flex gap-2" role="radiogroup" aria-label="Who cancelled?">
        <button type="button" role="radio" aria-checked={by === "customer"} onClick={() => choose("customer")} className={pick(by === "customer")}>Customer cancelled</button>
        <button type="button" role="radio" aria-checked={by === "yaadigo"} onClick={() => choose("yaadigo")} className={pick(by === "yaadigo")}>We cancelled</button>
      </div>
      {paid > 0 && (
        <label className="text-[12px] font-semibold text-paper-text-muted">
          Refund, out of {money(paid)} paid
          <input type="number" min="0" max={paid} step="any" required value={refund} onChange={(e) => setRefund(e.target.value)} className={field} />
          <span className="mt-1 block font-normal">
            {by === "yaadigo"
              ? "We called it off, so all of it goes back."
              : policyRefund == null
                ? "This trip has no fixed policy. Use the terms on its quote."
                : `By the policy, ${days} day${days === 1 ? "" : "s"} before the trip.`}
          </span>
        </label>
      )}
      <label className="text-[12px] font-semibold text-paper-text-muted">
        Why
        <input required minLength={3} maxLength={300} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Plans changed" className={field} />
      </label>
      <p className="text-[12.5px] text-paper-text-muted">The seats go back on sale and the customer is told. The refund is then sent from Payments.</p>
      {error && <p role="alert" className="text-[12.5px] font-semibold text-danger">{error}</p>}
      <div className="flex gap-2">
        <button type="submit" disabled={busy} className="h-11 flex-1 rounded-xl bg-danger px-3 text-[13.5px] font-bold text-white disabled:opacity-50">{busy ? "Cancelling…" : "Cancel the booking"}</button>
        <button type="button" onClick={() => setOpen(false)} className="h-11 rounded-xl border border-paper-line-strong px-4 text-[13.5px] font-semibold text-paper-text-muted">Keep it</button>
      </div>
    </form>
  );
}
