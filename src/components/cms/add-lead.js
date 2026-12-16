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
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });

  async function save(event) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/admin/leads", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(form) });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.message ?? "That didn't save. Try again.");
      setForm(blank);
      setOpen(false);
      router.push(`/admin/leads/${data.lead.id}`);
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  if (!open) {
    return (
      <button type="button" onClick={() => setOpen(true)} className="tap mt-3 inline-flex h-9 items-center rounded-full bg-accent px-4 text-[12.5px] font-semibold text-white">
        + Add a lead
      </button>
    );
  }

  return (
    <form onSubmit={save} className="mt-3 grid grid-cols-2 gap-2 rounded-2xl border border-paper-line bg-card p-4 sm:grid-cols-3">
      <input className={field} placeholder="Name" value={form.name} onChange={set("name")} required minLength={2} />
      <input className={field} placeholder="Phone" inputMode="tel" value={form.phone} onChange={set("phone")} />
      <input className={field} placeholder="Email" type="email" value={form.email} onChange={set("email")} />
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
      </div>
    </form>
  );
}
