"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { quotationMessage, whatsappLink } from "@/lib/crm/whatsapp-link";

/** Open the customer's WhatsApp with the message and the link written. */
export function openWhatsApp(customer, quotation) {
  // Back from WhatsApp, the page is read again: it is a sent quotation now.
  window.addEventListener("pageshow", (event) => event.persisted && window.location.reload(), { once: true });
  window.location.href = whatsappLink(
    customer.phone,
    quotationMessage({
      name: customer.name,
      title: quotation.title,
      total: quotation.total,
      travellers: quotation.travellers,
      version: quotation.version,
      link: `${window.location.origin}/q/${quotation.token}`,
    })
  );
}

/** Mark a saved draft as sent. Returns the quotation, or throws a sentence to show. */
export async function sendDraft(id, email) {
  let response;
  try {
    response = await fetch("/api/admin/quotations", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id, action: "send", ...(email ? { email } : {}) }),
    });
  } catch {
    throw new Error("Couldn't reach the server. Nothing was sent.");
  }
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.message ?? "That didn't send. Try again.");
  return data.quotation;
}

/** The send button under a draft's preview. */
export default function QuoteSendButton({ id, customer }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [email, setEmail] = useState("");
  const askEmail = !customer.email && !customer.practice;
  const router = useRouter();

  async function send() {
    setBusy(true);
    setError(null);
    try {
      const sent = await sendDraft(id, askEmail ? email.trim() : null);
      if (customer.phone) openWhatsApp(customer, sent);
      else router.push(`/admin/quotations/${id}`);
    } catch (problem) {
      setError(problem.message);
      setBusy(false);
    }
  }

  return (
    <div>
      {askEmail && (
        <input type="email" autoComplete="off" value={email} onChange={(e) => setEmail(e.target.value)} aria-label="Their email" placeholder="Their email, for receipts and tickets" className="mb-2 h-12 w-full rounded-xl border border-paper-line-strong bg-paper px-3 text-[16px] text-paper-text outline-none focus:border-accent" />
      )}
      <button type="button" onClick={send} disabled={busy} className="h-12 w-full rounded-xl bg-accent px-5 text-[15px] font-bold text-white disabled:opacity-50">
        {busy ? "Sending…" : customer.phone ? "Send on WhatsApp" : "Send by email"}
      </button>
      {error && <p role="alert" className="mt-2 text-[13px] font-semibold text-danger">{error}</p>}
    </div>
  );
}
