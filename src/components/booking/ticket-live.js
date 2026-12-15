"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";

/**
 * The live bits of a ticket that is still waiting for its payment: the
 * countdown, the Pay button, and a quiet re-check so the page turns into the
 * ticket by itself when the payment lands (the gateway tells the server, not
 * this tab).
 */
export default function TicketLive({
  token,
  expiresAt,
  payUrl,
  amountLabel,
  testPay,
}) {
  const router = useRouter();
  const [now, setNow] = useState(() => Date.now());
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  useEffect(() => {
    const tick = setInterval(() => setNow(Date.now()), 1000);
    const check = setInterval(() => router.refresh(), 5000);
    return () => {
      clearInterval(tick);
      clearInterval(check);
    };
  }, [router]);

  const left = Math.max(0, new Date(expiresAt).getTime() - now);
  const mm = String(Math.floor(left / 60_000)).padStart(2, "0");
  const ss = String(Math.floor((left % 60_000) / 1000)).padStart(2, "0");

  async function payTest() {
    setBusy(true);
    setMessage("");
    const res = await fetch(`/api/book/${token}/test-pay`, { method: "POST" });
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      setMessage(data.message ?? "That didn't go through.");
      setBusy(false);
      return;
    }
    router.refresh();
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center justify-between rounded-2xl bg-sun-soft px-4 py-3">
        <span className="text-[13px] font-semibold text-paper-text">
          Seats kept for you
        </span>
        <span
          className="font-mono text-[20px] font-bold tabular-nums text-paper-text"
          aria-live="off"
        >
          {mm}:{ss}
        </span>
      </div>
      {testPay ? (
        <button
          type="button"
          onClick={payTest}
          disabled={busy || left === 0}
          className="w-full rounded-2xl bg-accent px-6 py-4 text-[15px] font-bold text-white transition-transform active:scale-[0.99] disabled:opacity-60"
        >
          {busy ? "Paying…" : `Pay ${amountLabel} (test, no money moves)`}
        </button>
      ) : (
        <a
          href={payUrl}
          className="block w-full rounded-2xl bg-accent px-6 py-4 text-center text-[15px] font-bold text-white transition-transform active:scale-[0.99]"
        >
          Pay {amountLabel}
        </a>
      )}
      {message && (
        <p
          role="alert"
          className="text-center text-[12.5px] font-semibold text-danger"
        >
          {message}
        </p>
      )}
      <p className="text-center text-[11.5px] leading-relaxed text-paper-text-faint">
        UPI, cards and net banking. This page updates by itself once the payment
        goes through.
      </p>
    </div>
  );
}
