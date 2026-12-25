"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { money } from "@/lib/crm/schema";
import { payRequestMessage, receiptMessage, whatsappLink } from "@/lib/crm/whatsapp-link";

/**
 * The money on one quotation: paid, due, every payment, and the one thing to
 * do next. They pay on the quotation's own link, so asking for money and
 * sending a receipt are each one tap to WhatsApp.
 */

const main = "flex h-12 w-full items-center justify-center rounded-xl bg-accent px-4 text-center text-[15px] font-bold text-white disabled:opacity-50";
const quiet = "flex h-11 w-full items-center justify-center rounded-xl border border-paper-line-strong px-3 text-center text-[13.5px] font-bold text-paper-text disabled:opacity-50";
const line = "flex justify-between gap-4 py-0.5 text-[14px]";

export default function QuoteMoney({ quotation, info, customer, canChange, canAsk }) {
  const router = useRouter();
  const [editing, setEditing] = useState(false);
  const [amount, setAmount] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  const link = typeof window === "undefined" ? "" : `${window.location.origin}/q/${quotation.token}`;
  const said = { name: customer.name, title: quotation.title, link };
  const ask = info.toConfirm || info.due;
  const payable = !info.why;
  const last = info.payments.find((p) => p.amount > 0);
  const percent = info.total ? Math.round((info.advance / info.total) * 100) : 0;

  async function save(value) {
    setBusy(true);
    setError(null);
    try {
      const response = await fetch("/api/admin/quotations", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: quotation.id, action: "advance", advance: value }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) return setError(data.message ?? "That didn't save. Try again.");
      setEditing(false);
      router.refresh();
    } catch {
      setError("Couldn't reach the server.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="mt-3 max-w-2xl rounded-2xl border border-paper-line bg-card p-4" aria-label="Payments">
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="text-[15px] font-bold text-paper-text">Payments</h2>
        {info.reference && info.bookingId && canAsk && (
          <Link href={`/admin/bookings/${info.bookingId}`} className="py-1 text-[13px] font-bold text-accent-deep">{info.reference} →</Link>
        )}
      </div>

      <div className="mt-2 grid grid-cols-3 gap-2 text-center">
        {[["Total", info.total, "text-paper-text"], ["Paid", info.collected, "text-good"], ["Due", info.due, info.due ? "text-warn" : "text-good"]].map(([name, value, tone]) => (
          <div key={name} className="rounded-xl bg-paper-dim px-1 py-2">
            <p className="text-[12px] text-paper-text-muted">{name}</p>
            <p className={`text-[15px] font-bold ${tone}`}>{money(value)}</p>
          </div>
        ))}
      </div>

      <div className="mt-3">
        {info.toConfirm > 0 ? (
          <div className="flex items-start justify-between gap-3">
            <p className="text-[14px] text-paper-text">
              {info.collected > 0 ? <><strong>{money(info.toConfirm)}</strong> more confirms the booking. The advance is {money(info.advance)}.</> : <>Advance to confirm: <strong>{money(info.advance)}</strong>{percent ? ` (${percent}%)` : ""}</>}
            </p>
            {canChange && !editing && (
              <button type="button" onClick={() => { setAmount(String(info.advance)); setEditing(true); }} className="shrink-0 py-0.5 text-[13.5px] font-bold text-accent-deep">Change</button>
            )}
          </div>
        ) : (
          info.due > 0 && info.later[0] && <p className="text-[14px] text-paper-text">{info.later.map((l) => `${money(l.amount)} ${l.words}`).join(", then ")}</p>
        )}
        {editing && (
          <form onSubmit={(e) => { e.preventDefault(); save(Number(amount)); }} className="mt-2">
            <div className="flex gap-2">
              <input autoFocus type="number" inputMode="numeric" min="1" max={info.total} step="1" required aria-label="Advance in rupees" value={amount} onFocus={(e) => e.target.select()} onChange={(e) => setAmount(e.target.value)} className="h-11 min-w-0 flex-1 rounded-xl border border-paper-line-strong bg-paper px-3 text-[16px] font-semibold outline-none focus:border-accent" />
              <button type="submit" disabled={busy} className="h-11 rounded-xl bg-accent px-5 text-[14px] font-bold text-white disabled:opacity-50">{busy ? "Saving…" : "Save"}</button>
              <button type="button" onClick={() => setEditing(false)} className="h-11 px-2 text-[13.5px] font-bold text-paper-text-muted">Cancel</button>
            </div>
            <p className="mt-1.5 text-[12.5px] text-paper-text-muted">Their page changes at once. They can still type another amount; the booking confirms when this much is paid.</p>
          </form>
        )}
      </div>

      {info.payments.length > 0 && (
        <ul className="mt-3 border-t border-paper-line pt-2">
          {info.payments.map((p) => (
            <li key={p.id} className="py-1.5">
              <p className={line}><span className="text-paper-text">{p.amount < 0 ? "Refunded" : "Paid"} {p.on}, {p.method}</span><strong className={p.amount < 0 ? "text-danger" : "text-good"}>{money(Math.abs(p.amount))}</strong></p>
              <p className="break-all text-[12.5px] text-paper-text-muted">{[p.version ? `on the v${p.version} link` : p.by ? `added by ${p.by}` : null, p.reference].filter(Boolean).join(" · ")}</p>
            </li>
          ))}
        </ul>
      )}

      {info.waiting.filter((w) => !w.fromPage).map((w) => (
        <p key={w.id} className="mt-2 text-[13px] text-paper-text-muted">Payment link for {money(w.amount)} sent {w.on}, not paid yet.</p>
      ))}
      {info.waiting.some((w) => w.fromPage) && <p className="mt-2 text-[13px] text-paper-text-muted">They opened the payment page and have not paid yet.</p>}
      {info.failed > 0 && info.due > 0 && <p className="mt-2 text-[13px] font-semibold text-danger">{info.failed === 1 ? "A payment" : `${info.failed} payments`} didn&apos;t go through. They can try again on the same link.</p>}
      {info.why === "seats" && <p className="mt-2 text-[13px] text-paper-text-muted">Confirm the seats on the booking first. They can pay after that.</p>}
      {info.why === "partner" && <p className="mt-2 text-[13px] text-paper-text-muted">A partner runs this trip, so the booking amount is collected from the booking.</p>}
      {info.why === "offline" && <p className="mt-2 text-[13px] text-paper-text-muted">Razorpay isn&apos;t set up here, so they can&apos;t pay online.</p>}

      <div className="mt-3 flex flex-col gap-2 empty:hidden">
        {canAsk && payable && quotation.status === "approved" && ask > 0 && (
          <a href={whatsappLink(customer.phone, payRequestMessage({ ...said, amount: ask, confirms: info.toConfirm > 0, due: info.toConfirm > 0 ? null : info.later[0]?.words }))} target="_blank" rel="noopener noreferrer" className={info.toConfirm > 0 ? main : quiet}>
            Ask for {money(ask)} on WhatsApp
          </a>
        )}
        {canAsk && last && (
          <a href={whatsappLink(customer.phone, receiptMessage({ ...said, amount: last.amount, on: last.on, reference: info.reference, due: info.due, toConfirm: info.toConfirm, next: info.later[0] ?? null }))} target="_blank" rel="noopener noreferrer" className={quiet}>
            Send the receipt on WhatsApp
          </a>
        )}
      </div>
      {error && <p role="alert" className="mt-2 text-[13px] font-semibold text-danger">{error}</p>}
    </section>
  );
}
