"use client";

import { useState } from "react";
import { CHECKOUT_MINUTES } from "@/lib/marketplace/checkout-shared";

const money = (value) => `₹${Number(value || 0).toLocaleString("en-IN")}`;

/**
 * Book and pay in one go, for a partner's batch.
 *
 * Posts the choices, never the money: the server prices everything again
 * from the live batch (lib/marketplace/checkout.js). On success the browser
 * goes straight to the payment page, and comes back to the ticket.
 */
export default function OnlineCheckout({
  tour,
  departure,
  sharingId,
  pickupId,
  travellers,
  advance,
  total,
}) {
  // Pay just the booking amount now and the rest to the trip's operator, or
  // the whole trip now. Either way the seats are confirmed the same.
  const [payInFull, setPayInFull] = useState(false);
  const [problems, setProblems] = useState({});
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  async function book(event) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setBusy(true);
    setProblems({});
    setMessage("");
    const res = await fetch("/api/book", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        tripSlug: tour.slug,
        departureId: departure.id,
        sharingId,
        pickupId,
        travellers,
        name: form.get("name"),
        phone: form.get("phone"),
        email: form.get("email"),
        payInFull,
      }),
    });
    const data = await res.json().catch(() => ({}));
    if (res.ok && data.payUrl) {
      window.location.assign(data.payUrl);
      return;
    }
    setProblems(data.problems ?? {});
    setMessage(
      data.problems
        ? ""
        : (data.message ?? "That didn't go through. Try again."),
    );
    setBusy(false);
  }

  const field =
    "w-full rounded-xl border bg-paper px-3.5 py-3 text-[14px] outline-none focus:border-accent";
  const border = (name) =>
    problems[name] ? "border-danger" : "border-paper-line-strong";

  const option = (full) =>
    `tap flex flex-1 flex-col rounded-xl px-3 py-2.5 text-left ring-1 ${
      payInFull === full ? "bg-accent-soft ring-accent" : "bg-paper ring-paper-line-strong"
    }`;

  return (
    <form onSubmit={book} className="flex flex-col gap-2.5" noValidate>
      {total > advance && (
        <div className="flex gap-2" role="radiogroup" aria-label="How much to pay now">
          <button type="button" role="radio" aria-checked={!payInFull} onClick={() => setPayInFull(false)} className={option(false)}>
            <span className="text-[13px] font-bold text-paper-text">{money(advance)} now</span>
            <span className="text-[11.5px] text-paper-text-muted">Rest to the trip team</span>
          </button>
          <button type="button" role="radio" aria-checked={payInFull} onClick={() => setPayInFull(true)} className={option(true)}>
            <span className="text-[13px] font-bold text-paper-text">{money(total)} now</span>
            <span className="text-[11.5px] text-paper-text-muted">Paid in full, done</span>
          </button>
        </div>
      )}
      <input
        name="name"
        required
        placeholder="Name on the booking"
        autoComplete="name"
        className={`${field} ${border("name")}`}
      />
      {problems.name && (
        <p className="text-[12px] font-semibold text-danger">{problems.name}</p>
      )}
      <input
        name="phone"
        required
        type="tel"
        inputMode="numeric"
        placeholder="Mobile number"
        autoComplete="tel"
        className={`${field} ${border("phone")}`}
      />
      {problems.phone && (
        <p className="text-[12px] font-semibold text-danger">
          {problems.phone}
        </p>
      )}
      <input
        name="email"
        type="email"
        placeholder="Email (optional)"
        autoComplete="email"
        className={`${field} ${border("email")}`}
      />
      {problems.email && (
        <p className="text-[12px] font-semibold text-danger">
          {problems.email}
        </p>
      )}
      {message && (
        <p
          role="alert"
          className="rounded-xl border border-danger/30 bg-danger/5 px-3.5 py-2.5 text-[12.5px] font-semibold text-paper-text"
        >
          {message}
        </p>
      )}
      <button
        type="submit"
        disabled={busy}
        className="mt-1 w-full rounded-xl bg-accent px-6 py-4 text-[15px] font-bold text-white transition-transform active:scale-[0.99] disabled:opacity-60"
      >
        {busy ? "Keeping your seats…" : `Pay ${money(payInFull ? total : advance)} and book`}
      </button>
      <p className="text-center text-[11.5px] leading-relaxed text-paper-text-faint">
        Your {travellers === 1 ? "seat is" : "seats are"} kept for{" "}
        {CHECKOUT_MINUTES} minutes while you pay. The ticket opens as soon as it
        goes through.
      </p>
    </form>
  );
}
