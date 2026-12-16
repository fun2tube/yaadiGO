"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

const PROGRESS_LABEL = {
  new: "Not called yet",
  contacted: "Talked to them",
  quoted: "Sent a quote",
  won: "Booked",
  lost: "Didn't book",
};

async function send(url, method, body) {
  const res = await fetch(url, {
    method,
    headers: { "content-type": "application/json" },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.message ?? "That didn't save. Try again.");
  return data;
}

/**
 * "Sell to agents" on an enquiry no YaadiGo trip fits. Staff check the text
 * agents will read (contacts are taken out, and taken out again on save),
 * set the price in credits and how many may buy, and can give the agent who
 * runs that destination the first look.
 */
export default function SellLead({
  leadId,
  draft,
  facts = {},
  settings,
  verified,
  corporate = false,
  budgetBands = [],
  tripTypes = [],
  candidates,
  listing,
  buyers,
  firstLookHours,
  canWrite,
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [destination, setDestination] = useState(draft.destination);
  const [request, setRequest] = useState(draft.request);
  const [price, setPrice] = useState(String(settings?.creditsPerLead ?? 1));
  const [maxBuyers, setMaxBuyers] = useState(String(settings?.maxBuyers ?? 3));
  const [month, setMonth] = useState(facts.travelMonth ?? "");
  const [people, setPeople] = useState(facts.groupSize ? String(facts.groupSize) : "");
  const [budgetBand, setBudgetBand] = useState(facts.budgetBand ?? "");
  const [tripType, setTripType] = useState(facts.tripType ?? "");
  const [firstLook, setFirstLook] = useState(candidates[0]?.agentId ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  async function run(fn) {
    setBusy(true);
    setError(null);
    try {
      await fn();
      setOpen(false);
      router.refresh();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  const live = listing?.status === "listed";
  const sold = buyers.filter((b) => !b.creditedAt).length;

  if (listing) {
    return (
      <div className="mt-2 rounded-2xl border border-paper-line bg-card p-4">
        <div className="flex flex-wrap items-center gap-2">
          <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${live ? "bg-lime text-accent-deep" : "bg-paper-dim text-paper-text-muted"}`}>
            {live ? "For sale" : "Taken off sale"}
          </span>
          <span className="text-[13px] font-semibold text-paper-text">
            {listing.priceCredits} credits · {sold} of {listing.maxBuyers} sold
          </span>
          {live && canWrite && (
            <button
              type="button"
              disabled={busy}
              onClick={() => run(() => send(`/api/admin/leads/${leadId}/listing`, "DELETE"))}
              className="tap ml-auto h-8 rounded-full border border-paper-line px-3 text-[12px] font-semibold text-paper-text-muted hover:border-danger hover:text-danger"
            >
              Take off sale
            </button>
          )}
        </div>
        <p className="mt-2 whitespace-pre-line text-[12.5px] leading-relaxed text-paper-text-muted">
          <span className="font-semibold text-paper-text">{listing.firstName}</span> · {listing.destination}
          {"\n"}
          {listing.request}
        </p>
        {buyers.length > 0 && (
          <ul className="mt-3 flex flex-col divide-y divide-paper-line border-t border-paper-line">
            {buyers.map((b) => (
              <li key={b.id} className="flex items-center justify-between gap-3 py-2 text-[12.5px]">
                <span className="font-medium text-paper-text">{b.businessName}</span>
                <span className={b.creditedAt ? "text-paper-text-faint line-through" : "text-paper-text-muted"}>
                  {b.creditedAt ? "Credited back" : PROGRESS_LABEL[b.progress] ?? b.progress}
                </span>
              </li>
            ))}
          </ul>
        )}
        {error && <p className="mt-2 text-[12px] text-danger">{error}</p>}
      </div>
    );
  }

  if (!canWrite) return null;
  if (corporate && !settings?.sellCorporate) {
    return (
      <p className="mt-2 rounded-2xl border border-dashed border-paper-line-strong px-4 py-3 text-[12.5px] text-paper-text-muted">
        <span className="block text-[13.5px] font-semibold text-paper-text">Corporate enquiry</span>
        This stays with the YaadiGo team. To sell corporate enquiries to agents, turn it on in Lead settings.
      </p>
    );
  }
  if (!verified && settings?.verifyRequired !== false) {
    return (
      <p className="mt-2 rounded-2xl border border-dashed border-paper-line-strong px-4 py-3 text-[12.5px] text-paper-text-muted">
        <span className="block text-[13.5px] font-semibold text-paper-text">Sell to agents</span>
        Check this enquiry by WhatsApp or call above first. Only checked leads go to agents.
      </p>
    );
  }
  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="tap mt-2 flex w-full items-center justify-between rounded-2xl border border-dashed border-paper-line-strong px-4 py-3 text-left"
      >
        <span>
          <span className="block text-[13.5px] font-semibold text-paper-text">Sell to agents</span>
          <span className="block text-[12px] text-paper-text-muted">When none of our trips fits. You can still work it yourself until someone buys.</span>
        </span>
        <span className="text-[12px] font-semibold text-accent">Set up</span>
      </button>
    );
  }

  const field = "rounded-lg border border-paper-line bg-card px-2.5 text-[13px] text-paper-text focus:border-accent focus:outline-none";
  const label = "flex flex-col gap-1 text-[11px] font-medium text-paper-text-faint";
  return (
    <form
      className="mt-2 flex flex-col gap-3 rounded-2xl border border-paper-line bg-card p-4"
      onSubmit={(e) => {
        e.preventDefault();
        run(() =>
          send(`/api/admin/leads/${leadId}/listing`, "POST", {
            firstName: draft.firstName,
            destination,
            request,
            priceCredits: Number(price),
            maxBuyers: Number(maxBuyers),
            travelMonth: month || null,
            groupSize: people || null,
            budgetBand: budgetBand || null,
            tripType: tripType || null,
            firstLookAgentId: firstLook || null,
          })
        );
      }}
    >
      <p className="text-[12px] text-paper-text-muted">
        Agents see this and the first name <span className="font-semibold text-paper-text">{draft.firstName}</span>. The phone and email unlock only for buyers.
      </p>
      <label className={label}>
        Destination
        <input className={`${field} h-9`} value={destination} onChange={(e) => setDestination(e.target.value)} required minLength={2} maxLength={120} />
      </label>
      <label className={label}>
        What agents read
        <textarea className={`${field} min-h-28 py-2 leading-relaxed`} value={request} onChange={(e) => setRequest(e.target.value)} required minLength={10} maxLength={1200} />
      </label>
      <div className="grid grid-cols-2 gap-2">
        <label className={label}>
          Travel month
          <input type="month" className={`${field} h-9`} value={month} onChange={(e) => setMonth(e.target.value)} />
        </label>
        <label className={label}>
          People
          <input className={`${field} h-9`} inputMode="numeric" value={people} onChange={(e) => setPeople(e.target.value.replace(/\D/g, ""))} />
        </label>
        <label className={label}>
          Budget per person
          <select className={`${field} h-9`} value={budgetBand} onChange={(e) => setBudgetBand(e.target.value)}>
            <option value="">Not known</option>
            {budgetBands.map((b) => (
              <option key={b.value} value={b.value}>
                {b.label}
              </option>
            ))}
          </select>
        </label>
        <label className={label}>
          Trip type
          <select className={`${field} h-9`} value={tripType} onChange={(e) => setTripType(e.target.value)}>
            <option value="">Not known</option>
            {tripTypes.map((t) => (
              <option key={t.value} value={t.value}>
                {t.label}
              </option>
            ))}
          </select>
        </label>
      </div>
      <p className="-mt-1 text-[11px] text-paper-text-faint">Agents filter the market by these.</p>
      <div className="grid grid-cols-2 gap-2">
        <label className={label}>
          Price in credits
          <input className={`${field} h-9`} inputMode="numeric" value={price} onChange={(e) => setPrice(e.target.value)} required placeholder="1 credit = 1 lead" />
        </label>
        <label className={label}>
          Agents who can buy
          <select className={`${field} h-9`} value={maxBuyers} onChange={(e) => setMaxBuyers(e.target.value)}>
            {[1, 2, 3, 4, 5].map((n) => (
              <option key={n} value={n}>
                {n === 1 ? "1 (exclusive)" : n}
              </option>
            ))}
          </select>
        </label>
      </div>
      {candidates.length > 0 && (
        <label className={label}>
          First look{firstLookHours ? ` for ${firstLookHours} hours` : ""}
          <select className={`${field} h-9`} value={firstLook} onChange={(e) => setFirstLook(e.target.value)}>
            <option value="">Nobody, open to all</option>
            {candidates.map((c) => (
              <option key={c.agentId} value={c.agentId}>
                {c.businessName} · runs {c.tripTitle}
              </option>
            ))}
          </select>
        </label>
      )}
      {error && <p className="text-[12px] text-danger">{error}</p>}
      <div className="flex items-center gap-2">
        <button type="submit" disabled={busy} className="tap h-9 rounded-full bg-accent px-4 text-[13px] font-semibold text-white disabled:opacity-60">
          {busy ? "Listing…" : "Put on sale"}
        </button>
        <button type="button" onClick={() => setOpen(false)} className="h-9 px-2 text-[12.5px] font-medium text-paper-text-muted">
          Cancel
        </button>
      </div>
    </form>
  );
}
