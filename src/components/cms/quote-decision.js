"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { money } from "@/lib/crm/schema";
import { CheckIcon, AlertIcon } from "@/components/icons";

/**
 * The customer's answer, and their payment, in one place.
 *
 * Approve and pay is one tap: the amount is filled in, and they can type
 * another they agreed on. Declining asks why, because "they said no" without
 * a reason is the least useful thing a CRM can record. Before they pay they
 * read the total, what they pay now, what is left and by when, and what
 * comes back if they cancel.
 *
 * `state` is lib/crm/quote-pay.js moneyOn(), cut down to what may be shown.
 */

const box = "no-print mt-7 scroll-mt-4 rounded-2xl border p-5";
const row = "flex justify-between gap-4 text-[14px]";
const main = "flex min-h-13 w-full items-center justify-center rounded-xl bg-accent px-5 py-3.5 text-[16px] font-bold text-white disabled:opacity-50";
const quiet = "min-h-12 rounded-xl border border-paper-line-strong px-4 py-3 text-[14px] font-semibold text-paper-text disabled:opacity-50";
const input = "h-13 w-full rounded-xl border border-paper-line-strong bg-paper px-3.5 text-[18px] font-bold text-paper-text outline-none focus:border-accent";

export default function QuoteDecision({ token, state, checking = false, cameBack = false, preview = false }) {
  const router = useRouter();
  const sent = state.status === "sent";
  const [amount, setAmount] = useState(String(state.suggest || ""));
  const [email, setEmail] = useState("");
  const [declining, setDeclining] = useState(false);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(null);
  const [error, setError] = useState(null);

  // Back from Razorpay: their message to us can take a few seconds.
  const [tries, setTries] = useState(0);
  const waiting = checking && tries < 12;
  useEffect(() => {
    if (!waiting) return undefined;
    const timer = setTimeout(() => {
      setTries((n) => n + 1);
      router.refresh();
    }, 5000);
    return () => clearTimeout(timer);
  }, [waiting, tries, router]);

  async function send(path, body, name) {
    if (preview) return;
    setBusy(name);
    setError(null);
    let stay = false;
    try {
      const response = await fetch(`/api/q/${token}${path}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const data = await response.json().catch(() => ({}));
      if (response.ok && data.url) {
        stay = true; // the button stays busy until Razorpay's page opens
        window.location.assign(data.url);
        return;
      }
      if (!response.ok) setError(data.message ?? "That didn't go through. Please try again.");
      if (response.ok || data.reload || response.status === 502) router.refresh();
    } catch {
      setError("Couldn't reach us. Check your connection and try again.");
    } finally {
      if (!stay) setBusy(null);
    }
  }
  // Back from paying: straight to the answer, not to the top of the plan.
  useEffect(() => {
    if (cameBack) document.getElementById("answer")?.scrollIntoView({ block: "start" });
  }, [cameBack]);
  // Back with the browser's own button: the page comes from memory, still busy.
  useEffect(() => {
    const back = (event) => event.persisted && window.location.reload();
    window.addEventListener("pageshow", back);
    return () => window.removeEventListener("pageshow", back);
  }, []);

  const typed = Number(amount);
  const wrong = !Number.isInteger(typed) || typed < 1 ? "Type an amount in whole rupees." : typed > state.due ? `Only ${money(state.due)} is left to pay.` : null;
  const pay = (event) => {
    event.preventDefault();
    if (wrong) return setError(wrong);
    if (state.needEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email.trim())) return setError("Add your email, so we can send the receipt.");
    return send("/pay", { amount: typed, seen: state.collected, email: email.trim() }, "pay");
  };

  if (declining) {
    return (
      <div className={`${box} border-accent/30 bg-accent/5`}>
        <label className="block">
          <span className="text-[15px] font-bold text-paper-text">What would you like changed?</span>
          <textarea
            value={note}
            onChange={(e) => setNote(e.target.value)}
            rows={3}
            maxLength={1000}
            placeholder="Price, dates, hotels…"
            className="mt-2 w-full rounded-xl border border-paper-line-strong bg-paper px-3.5 py-2.5 text-[16px] outline-none focus:border-accent"
          />
        </label>
        <div className="mt-2.5 flex gap-2">
          <button type="button" disabled={Boolean(busy)} onClick={() => send("", { decision: "rejected", note: note.trim() || undefined }, "no")} className={`${main} flex-1`}>
            {busy === "no" ? "Sending…" : "Send this to us"}
          </button>
          <button type="button" disabled={Boolean(busy)} onClick={() => setDeclining(false)} className={quiet}>Back</button>
        </div>
        {error && <Problem>{error}</Problem>}
      </div>
    );
  }

  const canPay = !state.why;
  const after = Math.max(0, state.due - (wrong ? 0 : typed));

  return (
    <div id="answer" inert={preview} className={`${box} ${state.confirmed || state.why === "paid" ? "border-good/40 bg-good/5" : "border-accent/30 bg-accent/5"}`}>
      {state.collected > 0 || state.confirmed ? (
        <p className="flex items-center gap-2 text-[17px] font-bold text-paper-text">
          {(state.confirmed || state.why === "paid") && <CheckIcon size={16} />}
          {state.why === "paid" ? "Paid in full. Thank you." : state.confirmed ? "Your booking is confirmed." : `${money(state.toConfirm)} more confirms your booking.`}
        </p>
      ) : (
        <p className="text-[17px] font-bold text-paper-text">{sent ? "Happy with this plan?" : "You approved this quotation."}</p>
      )}
      {state.reference && <p className="mt-0.5 text-[13.5px] text-paper-text-muted">Booking {state.reference}</p>}

      <dl className="mt-3 flex flex-col gap-1.5">
        <div className={row}><dt className="text-paper-text-muted">Trip total</dt><dd className="font-semibold text-paper-text">{money(state.total)}</dd></div>
        {state.payments.map((p) => (
          <div key={p.id} className={row}>
            <dt className="text-paper-text-muted">{p.amount < 0 ? "Refunded" : "Paid"} {p.on}, {p.method}</dt>
            <dd className="font-semibold text-good">{money(Math.abs(p.amount))}</dd>
          </div>
        ))}
        {state.collected > 0 && state.due > 0 && (
          <div className={`${row} border-t border-paper-line pt-1.5`}><dt className="font-bold text-paper-text">Still to pay</dt><dd className="font-bold text-paper-text">{money(state.due)}</dd></div>
        )}
        {state.confirmed && state.toConfirm === 0 && state.later.map((l, i) => (
          <div key={i} className={row}><dt className="text-paper-text-muted">Due {l.words}</dt><dd className="font-semibold text-paper-text">{money(l.amount)}</dd></div>
        ))}
      </dl>

      {waiting && state.due > 0 && (
        <p role="status" className="mt-3 rounded-xl bg-sun-soft px-4 py-3 text-[14px] leading-relaxed text-paper-text">
          <strong>Checking your payment…</strong> This page updates by itself. Please don&apos;t pay again yet.
        </p>
      )}
      {checking && !waiting && state.due > 0 && (
        <p role="status" className="mt-3 rounded-xl bg-sun-soft px-4 py-3 text-[14px] leading-relaxed text-paper-text">
          If your bank shows a payment that isn&apos;t listed here, it is safe and will appear soon. Call or message us on {state.phone} before you pay again.
        </p>
      )}

      {canPay && !waiting && (
        <form noValidate onSubmit={pay} className="mt-4 flex flex-col gap-3">
          <label className="block">
            <span className="text-[14px] font-semibold text-paper-text">{state.toConfirm > 0 ? "Pay now (₹)" : "Pay towards the balance (₹)"}</span>
            <input type="number" inputMode="numeric" min="1" max={state.due} step="1" value={amount} onFocus={(e) => e.target.select()} onChange={(e) => { setAmount(e.target.value); setError(null); }} className={`${input} mt-1`} />
          </label>
          {state.toConfirm > 0 && (
            <p className="-mt-1.5 text-[13.5px] leading-relaxed text-paper-text-muted">
              {!wrong && typed < state.toConfirm
                ? `${money(state.toConfirm)} confirms your booking. You can pay less now and add the rest on this page.`
                : `${money(state.toConfirm)} confirms your booking. You can type another amount.`}
            </p>
          )}
          <p className="text-[14px] text-paper-text empty:hidden">
            {wrong ? null : after > 0 ? <>Left after this: <strong>{money(after)}</strong>{state.later.length > 1 ? `, the next part ${state.later[0].words}` : state.later.length ? `, ${state.later[0].words}` : ""}.</> : "Nothing is left to pay after this."}
          </p>
          {state.needEmail && (
            <label className="block">
              <span className="text-[14px] font-semibold text-paper-text">Email for your receipt</span>
              <input type="email" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} className={`${input} mt-1 !text-[16px] !font-normal`} />
            </label>
          )}
          <div className="rounded-xl bg-paper-dim px-4 py-3 text-[13px] leading-relaxed text-paper-text">
            <p className="font-bold">If you cancel</p>
            <ul className="mt-1 flex flex-col gap-0.5">
              {state.cancellation.map((c) => (
                <li key={c.window} className="flex justify-between gap-4"><span className="text-paper-text-muted">{c.window}</span><span className="text-right">{c.charge}</span></li>
              ))}
            </ul>
          </div>
          <button type="submit" disabled={Boolean(busy)} className={main}>
            {busy === "pay" ? "Opening the payment page…" : `${sent ? "Approve and pay" : "Pay"} ${wrong ? "" : money(typed)}`}
          </button>
          <p className="-mt-1 text-center text-[13px] text-paper-text-muted">UPI, card or net banking, on Razorpay&apos;s secure page.</p>
        </form>
      )}

      {!canPay && state.said && <p className="mt-3 text-[14px] leading-relaxed text-paper-text">{state.said}</p>}

      {sent && !waiting && (
        <div className="mt-3 flex gap-2">
          <button type="button" disabled={Boolean(busy)} onClick={() => send("", { decision: "approved" }, "yes")} className={`${canPay ? quiet : main} flex-1`}>
            {busy === "yes" ? "Saving…" : canPay ? "Approve, pay later" : "Approve this quotation"}
          </button>
          <button type="button" disabled={Boolean(busy)} onClick={() => setDeclining(true)} className={`${quiet} flex-1`}>Ask for changes</button>
        </div>
      )}
      {error && <Problem>{error}</Problem>}
    </div>
  );
}

function Problem({ children }) {
  return (
    <p role="alert" className="mt-3 flex items-start gap-1.5 text-[14px] font-semibold text-danger">
      <AlertIcon size={14} className="mt-0.5 shrink-0" /> {children}
    </p>
  );
}
