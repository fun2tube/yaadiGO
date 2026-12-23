"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";

/** Asks Razorpay when the booking opens, and again on a tap, whether an open link or QR has been paid. */
export default function PaymentCheck({ bookingId }) {
  const router = useRouter();
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const asked = useRef(false);

  const check = useCallback(
    async (tapped) => {
      if (tapped) setBusy(true);
      try {
        const res = await fetch("/api/admin/payments/check", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ bookingId }),
        });
        const data = await res.json();
        if (data.recorded > 0) {
          setNote("Payment found and added.");
          router.refresh();
        } else if (tapped) {
          setNote(!res.ok || data.failed > 0 ? "Razorpay didn't answer. Try again in a minute." : "Not paid yet.");
        }
      } catch {
        if (tapped) setNote("Couldn't check. Try again in a minute.");
      } finally {
        if (tapped) setBusy(false);
      }
    },
    [bookingId, router]
  );

  useEffect(() => {
    if (asked.current) return;
    asked.current = true;
    check(false);
  }, [check]);

  return (
    <div className="mt-2 flex items-center gap-3">
      <button type="button" disabled={busy} onClick={() => check(true)} className="h-10 rounded-xl border border-paper-line-strong px-3.5 text-[13px] font-bold text-paper-text disabled:opacity-50">
        {busy ? "Checking…" : "Check if they paid"}
      </button>
      {note && <p role="status" className="text-[12.5px] font-semibold text-paper-text-muted">{note}</p>}
    </div>
  );
}
