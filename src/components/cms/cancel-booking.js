"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { money } from "@/lib/crm/schema";

/**
 * Cancel a booking and send the refund in one tap, or answer a customer who
 * asked to cancel. A note is always needed.
 *
 * @param online  rupees that can go back through Razorpay; 0 for cash
 */
export default function CancelBooking({ bookingId, paid, policyRefund, days, share, charge = 0, online = 0, canSend = false, asked = null }) {
  const [open, setOpen] = useState(Boolean(asked));
  const [by, setBy] = useState("customer");
  const [refund, setRefund] = useState(String(policyRefund ?? ""));
  const [reason, setReason] = useState("");
  const [later, setLater] = useState(false);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [offerLater, setOfferLater] = useState(false);
  const router = useRouter();

  const amount = paid > 0 ? Number(refund) || 0 : 0;
  const send = canSend && !later && amount > 0 && online >= amount;

  const choose = (value) => {
    setBy(value);
    // We called it off: everything they paid goes back.
    setRefund(String(value === "yaadigo" ? paid : (policyRefund ?? "")));
  };

  async function post(body, word) {
    setBusy(word);
    setError("");
    try {
      const res = await fetch("/api/admin/bookings/cancel", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ bookingId, reason, ...body }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setOfferLater(Boolean(data.sendFailed));
        return setError(data.message ?? "It was not saved.");
      }
      setOpen(false);
      router.refresh();
    } catch {
      setError("The connection dropped. Reload this page to see if it went through before trying again.");
    } finally {
      setBusy("");
    }
  }

  if (!open) {
    return (
      <button type="button" onClick={() => setOpen(true)} className="min-h-11 w-full rounded-xl border border-danger/50 px-4 text-[13.5px] font-bold text-danger">
        Cancel and refund
      </button>
    );
  }
  const field = "mt-1 h-11 w-full rounded-xl border border-paper-line-strong bg-paper px-3 text-[14px] text-paper-text";
  const pick = (on) => `min-h-11 flex-1 rounded-xl border px-3 text-[13px] font-bold ${on ? "border-ink bg-ink text-ink-text" : "border-paper-line-strong text-paper-text-muted"}`;
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        post({ action: "cancel", by, refund: amount, send }, "cancel");
      }}
      className="flex flex-col gap-3 rounded-2xl border border-danger/40 bg-card p-4"
    >
      <h3 className="text-[15px] font-bold text-paper-text">{asked ? "The customer asked to cancel" : "Cancel and refund"}</h3>
      {asked ? (
        <p className="text-[13.5px] leading-relaxed text-paper-text">
          {asked.when}: “{asked.reason}”
        </p>
      ) : (
        <div className="flex gap-2" role="radiogroup" aria-label="Who cancelled?">
          <button type="button" role="radio" aria-checked={by === "customer"} onClick={() => choose("customer")} className={pick(by === "customer")}>Customer cancelled</button>
          <button type="button" role="radio" aria-checked={by === "yaadigo"} onClick={() => choose("yaadigo")} className={pick(by === "yaadigo")}>We cancelled</button>
        </div>
      )}
      {paid > 0 && (
        <label className="text-[12px] font-semibold text-paper-text-muted">
          Refund, out of {money(paid)} paid
          <input type="number" min="0" max={paid} step="any" required value={refund} onChange={(e) => setRefund(e.target.value)} className={field} />
          <span className="mt-1 block font-normal">
            {by === "yaadigo"
              ? "We called it off, so all of it goes back, with nothing taken off."
              : policyRefund == null
                ? "This trip has no fixed policy. Use the terms on its quote."
                : `${days} day${days === 1 ? "" : "s"} before the trip: ${Math.round(share * 100)}% of what they paid${charge > 0 ? `, less Razorpay's charge of ${money(charge)}` : ""}.`}
          </span>
        </label>
      )}
      <label className="text-[12px] font-semibold text-paper-text-muted">
        Note (needed)
        <input required minLength={3} maxLength={300} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Why, in a few words" className={field} />
      </label>
      {amount > 0 && !send && (
        <p className="text-[12.5px] text-paper-text-muted">
          {online < amount ? "Not all of this was paid online. Send the refund by hand, then record it on this booking." : "The refund will wait under Cancellations until it is sent."}
        </p>
      )}
      {error && <p role="alert" className="text-[12.5px] font-semibold text-danger">{error}</p>}
      {offerLater && !later && (
        <button type="button" onClick={() => { setLater(true); setError(""); }} className="min-h-11 rounded-xl border border-paper-line-strong px-3 text-[13px] font-bold text-paper-text">
          Cancel now, send the refund later
        </button>
      )}
      <div className="flex flex-wrap gap-2">
        <button type="submit" disabled={Boolean(busy)} className="h-11 flex-1 rounded-xl bg-danger px-3 text-[13.5px] font-bold text-white disabled:opacity-50">
          {busy === "cancel" ? "Working…" : send ? `Cancel and refund ${money(amount)}` : "Cancel the booking"}
        </button>
        {asked ? (
          <button type="button" disabled={Boolean(busy) || reason.trim().length < 3} onClick={() => post({ action: "decline" }, "decline")} className="h-11 rounded-xl border border-paper-line-strong px-4 text-[13.5px] font-semibold text-paper-text-muted disabled:opacity-50">
            {busy === "decline" ? "Saving…" : "Say no"}
          </button>
        ) : (
          <button type="button" onClick={() => setOpen(false)} className="h-11 rounded-xl border border-paper-line-strong px-4 text-[13.5px] font-semibold text-paper-text-muted">Keep it</button>
        )}
      </div>
      <p className="text-[12px] text-paper-text-muted">{asked ? "Either way the customer gets one message. If you say no, your note goes to them." : "The seats go back on sale and the customer gets one message."}</p>
    </form>
  );
}
