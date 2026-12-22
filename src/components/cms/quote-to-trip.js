"use client";

import { useState } from "react";
import Link from "next/link";

/** On a quotation: turn its plan into a draft trip, without the customer. */
export default function QuoteToTrip({ quotationId, canPublish }) {
  const [state, setState] = useState({});

  async function make() {
    setState({ busy: true });
    try {
      const response = await fetch("/api/admin/trips/from-quotation", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ quotationId }),
      });
      const data = await response.json();
      setState(response.ok ? { done: data } : { error: data.message });
    } catch {
      setState({ error: "Couldn't reach the server. Check Trips before trying again." });
    }
  }

  return (
    <div className="mt-4 rounded-2xl border border-paper-line bg-card p-4">
      <p className="text-[14px] font-bold text-paper-text">Sell this trip again</p>
      <p className="mt-1 text-[12.5px] leading-relaxed text-paper-text-muted">
        Makes a draft trip from this plan and price. The customer&apos;s name, contact details and dates are left out, and nothing shows on the website until it is published.
      </p>
      {state.error && <p role="alert" className="mt-2 text-[12.5px] text-danger">{state.error}</p>}
      {state.done ? (
        <p role="status" className="mt-3 text-[13px] text-paper-text">
          {state.done.already ? "This quotation is already a trip." : canPublish ? "Draft made. Read it through before you publish." : "Draft made. An admin can check and publish it."}{" "}
          <Link href={state.done.href} className="font-bold text-accent-deep underline">Open the trip</Link>
        </p>
      ) : (
        <button type="button" onClick={make} disabled={state.busy} className="mt-3 h-10 rounded-full border border-paper-line-strong px-4 text-[13px] font-semibold text-paper-text disabled:opacity-50">
          {state.busy ? "Making the draft…" : "Add as a trip"}
        </button>
      )}
    </div>
  );
}
