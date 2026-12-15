"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

export default function MyTripsForm() {
  const router = useRouter();
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  async function find(event) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setBusy(true);
    setMessage("");
    const res = await fetch("/api/book", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "find",
        reference: form.get("reference"),
        phone: form.get("phone"),
      }),
    });
    const data = await res.json().catch(() => ({}));
    if (res.ok && data.token) {
      router.push(`/trip/${data.token}`);
      return;
    }
    setMessage(data.message ?? "That didn't work. Try again.");
    setBusy(false);
  }

  const field =
    "w-full rounded-2xl border border-paper-line-strong bg-card px-4 py-3.5 text-[15px] text-paper-text outline-none focus:border-accent";

  return (
    <form onSubmit={find} className="mt-6 flex flex-col gap-3">
      <label className="flex flex-col gap-1.5">
        <span className="text-[12.5px] font-semibold text-paper-text-muted">
          Booking code
        </span>
        <input
          name="reference"
          required
          placeholder="YG26-XXXXX"
          autoCapitalize="characters"
          className={`${field} font-mono uppercase`}
        />
      </label>
      <label className="flex flex-col gap-1.5">
        <span className="text-[12.5px] font-semibold text-paper-text-muted">
          Phone number
        </span>
        <input
          name="phone"
          required
          type="tel"
          inputMode="numeric"
          autoComplete="tel"
          placeholder="10-digit mobile"
          className={field}
        />
      </label>
      {message && (
        <p role="alert" className="text-[12.5px] font-semibold text-danger">
          {message}
        </p>
      )}
      <button
        type="submit"
        disabled={busy}
        className="mt-1 rounded-2xl bg-accent px-6 py-4 text-[15px] font-bold text-white transition-transform active:scale-[0.99] disabled:opacity-60"
      >
        {busy ? "Looking…" : "Open my booking"}
      </button>
    </form>
  );
}
