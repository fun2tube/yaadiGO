"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

const field = "h-9 w-full rounded-lg border border-paper-line bg-card px-2.5 text-[13px] text-paper-text focus:border-accent focus:outline-none";

/**
 * A lead staff add by hand (a call, a walk-in, an Instagram DM, a Meta lead
 * sheet). It lands in the same inbox as the website's, and a repeat phone or
 * email merges into the lead already there.
 */
export default function AddLead({ sources }) {
  const router = useRouter();
  const blank = { name: "", phone: "", email: "", destination: "", dates: "", groupSize: "", message: "", source: sources[0]?.value ?? "phone" };
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState(blank);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [heldBy, setHeldBy] = useState(null);
  const [passedOn, setPassedOn] = useState(null);
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });

  async function save(event, tellOwner = false) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    setHeldBy(null);
    try {
      const res = await fetch("/api/admin/leads", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ ...form, tellOwner }) });
      const data = await res.json().catch(() => ({}));
      if (data.heldBy) setHeldBy(data.heldBy);
      if (!res.ok) throw new Error(data.message ?? "That didn't save. Try again.");
      setForm(blank);
      setOpen(false);
      // A colleague's customer: they have the note, and it isn't ours to open.
      if (data.passedOn) {
        setPassedOn(true);
        return;
      }
      router.push(`/admin/leads/${data.lead.id}`);
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  if (!open) {
    return (
      <div className="mt-3 flex flex-wrap items-center gap-3">
        <button type="button" onClick={() => { setPassedOn(null); setOpen(true); }} className="tap inline-flex h-9 items-center rounded-full bg-accent px-4 text-[12.5px] font-semibold text-white">
          + Add a lead
        </button>
        {passedOn && <span className="text-[12.5px] font-semibold text-good">Passed on. Your colleague has an alert.</span>}
      </div>
    );
  }

  return (
    <form onSubmit={save} className="mt-3 grid grid-cols-2 gap-2 rounded-2xl border border-paper-line bg-card p-4 sm:grid-cols-3">
      <input className={field} placeholder="Name" value={form.name} onChange={set("name")} required minLength={2} />
      <input className={field} placeholder="Phone" inputMode="tel" value={form.phone} onChange={set("phone")} />
      <input className={field} placeholder="Email, for the quotation" type="email" value={form.email} onChange={set("email")} />
      <input className={field} placeholder="Where to" value={form.destination} onChange={set("destination")} />
      <input className={field} placeholder="When (e.g. June)" value={form.dates} onChange={set("dates")} />
      <input className={field} placeholder="People" inputMode="numeric" value={form.groupSize} onChange={set("groupSize")} />
      <select className={field} value={form.source} onChange={set("source")} aria-label="How they reached us">
        {sources.map((s) => (
          <option key={s.value} value={s.value}>
            {s.label}
          </option>
        ))}
      </select>
      <input className={`${field} col-span-2`} placeholder="Anything else they said" value={form.message} onChange={set("message")} />
      <div className="col-span-2 flex items-center gap-2 sm:col-span-3">
        <button type="submit" disabled={busy} className="tap h-9 rounded-full bg-accent px-4 text-[13px] font-semibold text-white disabled:opacity-60">
          {busy ? "Adding…" : "Add lead"}
        </button>
        <button type="button" onClick={() => setOpen(false)} className="h-9 px-2 text-[12.5px] font-medium text-paper-text-muted">
          Cancel
        </button>
        {error && <span className="text-[12px] text-danger">{error}</span>}
        {heldBy && (
          <button type="button" disabled={busy} onClick={(e) => save(e, true)} className="h-9 rounded-full border border-accent px-3.5 text-[12.5px] font-semibold text-accent-deep">
            Pass it to {heldBy}
          </button>
        )}
      </div>
    </form>
  );
}
