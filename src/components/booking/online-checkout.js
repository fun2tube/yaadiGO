"use client";

import { useEffect, useState } from "react";
import { CHECKOUT_MINUTES, policyFor } from "@/lib/marketplace/checkout-shared";

import { policyById, policyLines } from "@/lib/partners/offers-shared";

const money = (value) => `₹${Number(value || 0).toLocaleString("en-IN")}`;

/**
 * Book and pay in one go.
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
  initialCode = "",
}) {
  // Pay just the booking amount now and the rest to the trip's operator, or
  // the whole trip now. Either way the seats are confirmed the same.
  const [payInFull, setPayInFull] = useState(false);
  const own = !departure.agentId;
  const policy = policyById(policyFor(departure));
  const [problems, setProblems] = useState({});
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  // A coupon applies to the exact booking it was checked on; change the date,
  // seats or how much to pay now and it needs checking again.
  const [codeOpen, setCodeOpen] = useState(Boolean(initialCode));
  const [code, setCode] = useState(initialCode);
  const [offer, setOffer] = useState(null);
  const [codeNote, setCodeNote] = useState("");
  const offerKey = `${departure.id}|${sharingId}|${pickupId}|${travellers}|${payInFull}`;
  // An automatic deal (group, early bird) shows without typing anything.
  const [deal, setDeal] = useState(null);
  useEffect(() => {
    let live = true;
    fetch("/api/offers/check", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ tripSlug: tour.slug, departureId: departure.id, sharingId, pickupId, travellers, payInFull }),
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (live) setDeal(data?.discount ? { key: offerKey, code: data.code, label: data.label, discount: data.discount } : null);
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [offerKey, tour.slug, departure.id, sharingId, pickupId, travellers, payInFull]);
  const typed = offer && offer.key === offerKey ? offer : null;
  const autoDeal = deal && deal.key === offerKey ? deal : null;
  const applied = typed && (!autoDeal || typed.discount >= autoDeal.discount) ? typed : autoDeal;
  const discount = applied?.discount ?? 0;

  async function applyCode() {
    if (!code.trim()) return;
    setCodeNote("");
    const res = await fetch("/api/offers/check", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ code, tripSlug: tour.slug, departureId: departure.id, sharingId, pickupId, travellers, payInFull }),
    });
    const data = await res.json().catch(() => ({}));
    if (res.ok && data.discount) {
      setOffer(data.auto ? null : { key: offerKey, code: data.code, label: data.label, discount: data.discount });
      setCodeNote(
        data.auto
          ? `The ${data.label?.toLowerCase() ?? "deal"} already gives you more, so that's what you get.`
          : data.capped
            ? "Applied. This trip gets the most this code allows."
            : "",
      );
    } else {
      setOffer(null);
      setCodeNote(data.message ?? "That code didn't work.");
    }
  }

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
        // A typed code goes up; the server picks the best of it and any deal.
        coupon: typed?.code ?? undefined,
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
            <span className="text-[11.5px] text-paper-text-muted">{own ? "Rest before the trip" : "Rest to the trip team"}</span>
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
      {autoDeal && applied === autoDeal && (
        <p className="rounded-xl bg-[#ffb21f]/25 px-3 py-2 text-[12.5px] font-bold text-[#00390a]">
          {autoDeal.label}: {money(autoDeal.discount)} off, already applied
        </p>
      )}
      {own ? null : codeOpen ? (
        <div className="flex flex-col gap-1">
          <div className="flex gap-2">
            <input
              value={code}
              onChange={(e) => setCode(e.target.value.toUpperCase())}
              placeholder="Offer code"
              autoCapitalize="characters"
              className={`${field} border-paper-line-strong`}
            />
            <button type="button" onClick={applyCode} className="shrink-0 rounded-xl bg-paper-dim px-4 text-[13px] font-bold text-paper-text ring-1 ring-paper-line-strong active:scale-95">
              Apply
            </button>
          </div>
          {typed && applied === typed && <p className="text-[12.5px] font-semibold text-accent-deep">{typed.code}: {money(typed.discount)} off</p>}
          {codeNote && <p className="text-[12px] text-paper-text-muted">{codeNote}</p>}
        </div>
      ) : (
        <button type="button" onClick={() => setCodeOpen(true)} className="self-start text-[12.5px] font-semibold text-accent-deep">
          Have an offer code?
        </button>
      )}
      {policy && (
        <details className="rounded-xl bg-paper-dim px-3.5 py-2.5 text-[12.5px] text-paper-text-muted">
          <summary className="cursor-pointer font-semibold text-paper-text">If you cancel: {policy.label} policy</summary>
          <ul className="mt-1.5 flex flex-col gap-1">
            {policyLines(policy).map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
        </details>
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
        {busy ? "Keeping your slots…" : `Pay ${money((payInFull ? total : advance) - discount)} and book`}
      </button>
      <p className="text-center text-[11.5px] leading-relaxed text-paper-text-faint">
        Your {travellers === 1 ? "slot is" : "slots are"} kept for{" "}
        {CHECKOUT_MINUTES} minutes while you pay. The ticket opens as soon as it
        goes through.
      </p>
    </form>
  );
}
