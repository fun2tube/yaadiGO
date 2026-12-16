"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

/**
 * Is this enquiry real? Staff send a WhatsApp check from their own phone or
 * call, then record what came of it. Only a checked lead can be sold to
 * agents. Nothing is sent from here: the WhatsApp button opens staff's own
 * WhatsApp with the message ready.
 */
export default function VerifyLead({ leadId, verification, whatsappHref, phone, methods, outcomes, canWrite }) {
  const router = useRouter();
  const [method, setMethod] = useState(verification?.checkSentAt ? "whatsapp" : "call");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  async function post(body) {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/admin/leads/${leadId}/verify`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.message ?? "That didn't save. Try again.");
      setNote("");
      router.refresh();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  const status = verification?.status ?? null;
  const current = outcomes.find((o) => o.value === status);
  const tone = status === "verified" ? "bg-lime text-accent-deep" : status && status !== "pending" ? "bg-danger/10 text-danger" : "bg-paper-dim text-paper-text-muted";
  const when = (iso) => (iso ? new Date(iso).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }) : "");

  return (
    <section className="rounded-2xl border border-paper-line bg-card p-4">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="text-[13.5px] font-semibold text-paper-text">Is it real?</h2>
        <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${tone}`}>
          {current ? current.label : verification?.checkSentAt ? "WhatsApp check sent" : "Not checked yet"}
        </span>
        {verification?.byName && verification?.at && (
          <span className="text-[11.5px] text-paper-text-faint">
            {verification.byName} · {when(verification.at)}
          </span>
        )}
      </div>

      {canWrite && (
        <>
          {phone && (
            <div className="mt-3 flex flex-wrap gap-2">
              {whatsappHref && (
                <a
                  href={whatsappHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => post({ sent: true })}
                  className="tap rounded-full bg-[#25D366] px-3.5 py-1.5 text-[12.5px] font-bold text-white"
                >
                  Send WhatsApp check
                </a>
              )}
              <a href={`tel:${phone.replace(/[^\d+]/g, "")}`} className="tap rounded-full border border-paper-line-strong px-3.5 py-1.5 text-[12.5px] font-semibold text-paper-text">
                Call to check
              </a>
            </div>
          )}

          <div className="mt-3 flex items-center gap-1 text-[12px]">
            <span className="text-paper-text-faint">Checked by</span>
            {methods.map((m) => (
              <button
                key={m.value}
                type="button"
                onClick={() => setMethod(m.value)}
                className={`rounded-full px-2.5 py-1 font-semibold ${method === m.value ? "bg-ink text-ink-text" : "text-paper-text-muted hover:bg-paper-dim"}`}
              >
                {m.label}
              </button>
            ))}
          </div>
          <input
            value={note}
            onChange={(e) => setNote(e.target.value)}
            maxLength={500}
            placeholder="Note (optional): what they said"
            className="mt-2 h-9 w-full rounded-lg border border-paper-line bg-card px-2.5 text-[13px] text-paper-text focus:border-accent focus:outline-none"
          />
          <div className="mt-2 flex flex-wrap gap-1.5">
            {outcomes.map((o) => (
              <button
                key={o.value}
                type="button"
                disabled={busy}
                onClick={() => post({ method, outcome: o.value, note })}
                className={`tap rounded-full px-3 py-1.5 text-[12px] font-semibold disabled:opacity-60 ${
                  o.good ? "bg-accent text-white" : "border border-paper-line text-paper-text-muted hover:border-paper-line-strong"
                }`}
              >
                {o.label}
              </button>
            ))}
          </div>
        </>
      )}
      {error && <p className="mt-2 text-[12px] text-danger">{error}</p>}
    </section>
  );
}
