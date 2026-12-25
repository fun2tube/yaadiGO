"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

/**
 * A website slot request can't be paid for until someone confirms it, because
 * confirming is what holds the slots. On a phone the bookings board is a long
 * scroll away, so the booking page offers the step right where the payment
 * link would be.
 */
export default function ConfirmBookingButton({ bookingId, seats, custom = false, advance = 0 }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const router = useRouter();

  async function confirm() {
    setBusy(true);
    setError(null);
    try {
      const response = await fetch("/api/admin/bookings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: bookingId, status: "confirmed" }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        setError(data.message ?? `The server answered ${response.status}.`);
        return;
      }
      router.refresh();
    } catch {
      setError("Couldn't reach the server. Check the connection and try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="rounded-2xl border border-paper-line bg-card p-4">
      <h3 className="font-display text-[14px] font-bold text-paper-text">{custom ? "Confirm this trip" : "Payment link or UPI QR"}</h3>
      <p className="mt-1.5 text-[12.5px] leading-relaxed text-paper-text-muted">
        {custom
          ? `The customer approved the quotation. Confirm once the hotels and transport are available, then take the ₹${Number(advance ?? 0).toLocaleString("en-IN")} advance. Recording a payment also confirms it.`
          : `This is a slot request. Confirm it to hold ${seats ? `the ${seats} slot${seats === 1 ? "" : "s"}` : "the slots"} on the date, then you can send the customer a payment link or a QR right here.`}
      </p>
      <button
        type="button"
        disabled={busy}
        onClick={confirm}
        className="mt-3 w-full rounded-xl bg-accent px-4 py-3 text-[13.5px] font-bold text-white disabled:opacity-50 sm:w-auto"
      >
        {busy ? "Confirming…" : custom ? "Confirm the booking" : "Confirm and hold the slots"}
      </button>
      {error && <p className="mt-2 text-[12.5px] font-semibold text-danger">{error}</p>}
    </section>
  );
}
