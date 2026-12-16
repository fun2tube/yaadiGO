"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { ImageField } from "@/components/cms/media-picker";
import { COUPON_TYPES, couponHeadline } from "@/lib/offers/shared";

const num = (v) => (v === null || v === undefined ? "" : String(v));

const field =
  "h-9 w-full rounded-lg border border-paper-line bg-card px-2.5 text-[13px] text-paper-text focus:border-accent focus:outline-none disabled:opacity-70";
const lbl = "mb-1 block text-[11.5px] font-semibold text-paper-text-faint";

const BLANK = { code: "", label: "", type: "percent", amount: "", maxDiscount: "", validFrom: "", validTo: "", maxUses: "", perPhone: "", minTravellers: "", trips: [], active: false, showOnSite: false };

function Input({ label, value, onChange, ...rest }) {
  return (
    <label className="block">
      <span className={lbl}>{label}</span>
      <input className={field} value={value ?? ""} onChange={(e) => onChange(e.target.value)} {...rest} />
    </label>
  );
}

function Check({ label, checked, onChange }) {
  return (
    <label className="flex items-center gap-2 text-[13px] text-paper-text">
      <input type="checkbox" checked={Boolean(checked)} onChange={(e) => onChange(e.target.checked)} className="h-4 w-4 accent-[#0b6b25]" />
      {label}
    </label>
  );
}

function CouponForm({ initial, trips, onSaved, onCancel }) {
  const [c, setC] = useState({ ...BLANK, ...initial });
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const set = (key) => (value) => setC((prev) => ({ ...prev, [key]: value }));

  async function save(event) {
    event.preventDefault();
    setBusy(true);
    setMsg("");
    const res = await fetch("/api/admin/offers", {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ coupon: c, previousCode: initial?.code || undefined }),
    });
    const data = await res.json().catch(() => ({}));
    setBusy(false);
    if (!res.ok) return setMsg(data.message ?? "That didn't save.");
    onSaved(data.coupon, initial?.code);
  }

  return (
    <form onSubmit={save} className="space-y-3 rounded-2xl border border-accent/30 bg-card p-4">
      <div className="grid gap-3 sm:grid-cols-3">
        <Input label="Code" placeholder="WINTER10" value={c.code} onChange={(v) => set("code")(v.toUpperCase())} />
        <label className="block">
          <span className={lbl}>Kind</span>
          <select className={field} value={c.type} onChange={(e) => set("type")(e.target.value)}>
            {COUPON_TYPES.map((t) => (
              <option key={t.value} value={t.value}>{t.label}</option>
            ))}
          </select>
        </label>
        <Input label={c.type === "percent" ? "Percent off" : "Rupees off"} type="number" min={1} value={c.amount} onChange={set("amount")} />
        <Input label="Short line for the site" placeholder="Winter drop for the squad" value={c.label} onChange={set("label")} />
        {c.type === "percent" && <Input label="Most off, in ₹ (optional)" type="number" min={1} value={c.maxDiscount} onChange={set("maxDiscount")} />}
        <Input label="Minimum travellers (optional)" type="number" min={1} max={20} value={c.minTravellers} onChange={set("minTravellers")} />
        <Input label="Starts (optional)" type="date" value={c.validFrom} onChange={set("validFrom")} />
        <Input label="Ends (optional)" type="date" value={c.validTo} onChange={set("validTo")} />
        <Input label="Total uses (empty: no limit)" type="number" min={1} value={c.maxUses} onChange={set("maxUses")} />
        <Input label="Uses per phone (empty: no limit)" type="number" min={1} value={c.perPhone} onChange={set("perPhone")} />
      </div>
      <label className="block">
        <span className={lbl}>Trips (none ticked: every trip that books online)</span>
        <div className="grid max-h-40 gap-1 overflow-y-auto rounded-lg border border-paper-line p-2 sm:grid-cols-2">
          {trips.map((t) => (
            <Check
              key={t.slug}
              label={t.title}
              checked={c.trips.includes(t.slug)}
              onChange={(on) => set("trips")(on ? [...c.trips, t.slug] : c.trips.filter((s) => s !== t.slug))}
            />
          ))}
        </div>
      </label>
      <div className="flex flex-wrap gap-4">
        <Check label="Switched on" checked={c.active} onChange={set("active")} />
        <Check label="Show on the Offers page and trip cards" checked={c.showOnSite} onChange={set("showOnSite")} />
      </div>
      <div className="flex items-center gap-3">
        <button disabled={busy} className="rounded-lg bg-accent px-4 py-2 text-[13px] font-bold text-white disabled:opacity-60">
          {busy ? "Saving…" : "Save code"}
        </button>
        <button type="button" onClick={onCancel} className="text-[13px] font-semibold text-paper-text-muted">
          Cancel
        </button>
        {msg && <span className="text-[12.5px] font-semibold text-danger">{msg}</span>}
      </div>
    </form>
  );
}

function AmountFields({ rule, onChange }) {
  return (
    <>
      <label className="block">
        <span className={lbl}>Kind</span>
        <select className={field} value={rule.type} onChange={(e) => onChange({ type: e.target.value })}>
          {COUPON_TYPES.map((t) => (
            <option key={t.value} value={t.value}>{t.label}</option>
          ))}
        </select>
      </label>
      <Input label={rule.type === "percent" ? "Percent off" : "Rupees off"} type="number" min={1} value={num(rule.amount)} onChange={(v) => onChange({ amount: v })} />
      {rule.type === "percent" && <Input label="Most off, in ₹ (optional)" type="number" min={1} value={num(rule.maxDiscount)} onChange={(v) => onChange({ maxDiscount: v })} />}
    </>
  );
}

function DealsEditor({ initialDeals, invites, canWrite }) {
  const [d, setD] = useState(initialDeals);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(null);
  const put = (key) => (patch) => setD((prev) => ({ ...prev, [key]: { ...prev[key], ...patch } }));

  async function save() {
    setBusy(true);
    setMsg(null);
    const res = await fetch("/api/admin/offers/deals", { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ deals: d }) });
    const data = await res.json().catch(() => ({}));
    setBusy(false);
    if (!res.ok) return setMsg({ ok: false, text: data.message ?? "That didn't save." });
    setD(data.deals);
    setMsg({ ok: true, text: "Saved." });
  }

  return (
    <section className="rounded-2xl border border-paper-line bg-card p-4 sm:p-5">
      <h2 className="text-[15px] font-bold text-paper-text">Automatic deals</h2>
      <p className="mt-0.5 text-[12.5px] text-paper-text-muted">
        Applied without a code. A booking gets one discount, the biggest of these and any code typed, and never more than YaadiGo&apos;s fee on it.
      </p>
      <fieldset disabled={!canWrite || busy} className="mt-3 space-y-3">
        <div className="space-y-2 rounded-xl bg-paper-dim p-3">
          <Check label="Group deal: on" checked={d.group.on} onChange={(on) => put("group")({ on })} />
          <div className="grid gap-2 sm:grid-cols-4">
            <Input label="When this many travel" type="number" min={2} max={20} value={num(d.group.minTravellers)} onChange={(v) => put("group")({ minTravellers: v })} />
            <AmountFields rule={d.group} onChange={put("group")} />
          </div>
        </div>
        <div className="space-y-2 rounded-xl bg-paper-dim p-3">
          <Check label="Early bird: on" checked={d.earlyBird.on} onChange={(on) => put("earlyBird")({ on })} />
          <div className="grid gap-2 sm:grid-cols-4">
            <Input label="First seats on each date" type="number" min={1} max={100} value={num(d.earlyBird.firstSeats)} onChange={(v) => put("earlyBird")({ firstSeats: v })} />
            <AmountFields rule={d.earlyBird} onChange={put("earlyBird")} />
          </div>
        </div>
        <div className="space-y-2 rounded-xl bg-paper-dim p-3">
          <Check label="Invite a friend: on" checked={d.referral.on} onChange={(on) => put("referral")({ on })} />
          <p className="text-[12px] text-paper-text-muted">
            Each paid booking gets its own invite code on the ticket. A friend who books with it gets this off, once per phone. What the person who invited them gets is up to you, outside the site for now. So far: {invites.made} codes made, {invites.used} used.
          </p>
          <div className="grid gap-2 sm:grid-cols-4">
            <AmountFields rule={d.referral} onChange={put("referral")} />
          </div>
        </div>
        <div className="flex items-center gap-3">
          <button type="button" onClick={save} className="ml-auto rounded-lg bg-accent px-4 py-2 text-[13px] font-bold text-white disabled:opacity-60">
            {busy ? "Saving…" : "Save deals"}
          </button>
        </div>
        {msg && <p className={`text-[12.5px] font-semibold ${msg.ok ? "text-accent-deep" : "text-danger"}`}>{msg.text}</p>}
      </fieldset>
    </section>
  );
}

export default function OffersManager({ initialCoupons, initialPromos, initialDeals, invites, uses, trips, canWrite }) {
  const router = useRouter();
  const [coupons, setCoupons] = useState(initialCoupons);
  const [editing, setEditing] = useState(null);
  const [promos, setPromos] = useState(initialPromos);
  const [promoMsg, setPromoMsg] = useState(null);
  const [busy, setBusy] = useState(false);
  const tripName = new Map(trips.map((t) => [t.slug, t.title]));

  function saved(coupon, previous) {
    setCoupons((list) => [coupon, ...list.filter((c) => c.code !== coupon.code && c.code !== previous)]);
    setEditing(null);
    router.refresh();
  }

  async function remove(code) {
    const res = await fetch(`/api/admin/offers?code=${encodeURIComponent(code)}`, { method: "DELETE" });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) return alertMsg(data.message);
    setCoupons((list) => list.filter((c) => c.code !== code));
  }
  const alertMsg = (text) => setPromoMsg({ ok: false, text: text ?? "That didn't work." });

  const setPromo = (i, patch) => setPromos((list) => list.map((p, j) => (j === i ? { ...p, ...patch } : p)));

  async function savePromos() {
    setBusy(true);
    setPromoMsg(null);
    const res = await fetch("/api/admin/offers/promos", { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ promos }) });
    const data = await res.json().catch(() => ({}));
    setBusy(false);
    if (!res.ok) return setPromoMsg({ ok: false, text: data.message ?? "That didn't save." });
    setPromos(data.promos);
    setPromoMsg({ ok: true, text: "Saved. The home page shows it now." });
  }

  return (
    <div className="space-y-6">
      <section>
        <div className="mb-2 flex items-center justify-between">
          <h2 className="text-[15px] font-bold text-paper-text">Codes</h2>
          {canWrite && editing === null && (
            <button onClick={() => setEditing("new")} className="rounded-lg bg-accent px-3 py-1.5 text-[12.5px] font-bold text-white">
              + Add a code
            </button>
          )}
        </div>
        {editing === "new" && <CouponForm initial={null} trips={trips} onSaved={saved} onCancel={() => setEditing(null)} />}
        {coupons.length === 0 && editing !== "new" && (
          <p className="rounded-2xl border border-paper-line bg-card px-4 py-3 text-[13px] text-paper-text-muted">No codes yet.</p>
        )}
        <ul className="space-y-2">
          {coupons.map((c) =>
            editing === c.code ? (
              <li key={c.code}>
                <CouponForm initial={{ ...c, amount: String(c.amount ?? ""), maxDiscount: c.maxDiscount ?? "", maxUses: c.maxUses ?? "", perPhone: c.perPhone ?? "", minTravellers: c.minTravellers ?? "" }} trips={trips} onSaved={saved} onCancel={() => setEditing(null)} />
              </li>
            ) : (
              <li key={c.code} className="flex flex-wrap items-center gap-3 rounded-2xl border border-paper-line bg-card px-4 py-3">
                <span className="font-mono text-[14px] font-bold text-paper-text">{c.code}</span>
                <span className="text-[13px] font-semibold text-accent-deep">{couponHeadline(c)}</span>
                <span className="text-[12px] text-paper-text-muted">
                  {[
                    c.active ? "On" : "Off",
                    c.showOnSite ? "shown on site" : null,
                    c.validFrom || c.validTo ? `${c.validFrom || "now"} to ${c.validTo || "open"}` : null,
                    c.trips?.length ? c.trips.map((s) => tripName.get(s) ?? s).join(", ") : "all trips",
                    `${uses[c.code] ?? 0}${c.maxUses ? ` of ${c.maxUses}` : ""} used`,
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </span>
                {canWrite && (
                  <span className="ml-auto flex gap-3 text-[12.5px] font-semibold">
                    <button onClick={() => setEditing(c.code)} className="text-accent-deep">Edit</button>
                    {!(uses[c.code] > 0) && (
                      <button onClick={() => remove(c.code)} className="text-paper-text-faint hover:text-danger">Delete</button>
                    )}
                  </span>
                )}
              </li>
            ),
          )}
        </ul>
      </section>

      <DealsEditor initialDeals={initialDeals} invites={invites} canWrite={canWrite} />

      <section className="rounded-2xl border border-paper-line bg-card p-4 sm:p-5">
        <h2 className="text-[15px] font-bold text-paper-text">Home page promos</h2>
        <p className="mt-0.5 text-[12.5px] text-paper-text-muted">Banners at the top of the home page while switched on and within their dates. A code here is only shown; it works once added above.</p>
        <fieldset disabled={!canWrite || busy} className="mt-3 space-y-3">
          {promos.map((p, i) => (
            <div key={i} className="space-y-2 rounded-xl bg-paper-dim p-3">
              <div className="grid gap-2 sm:grid-cols-2">
                <Input label="Title" value={p.title} onChange={(v) => setPromo(i, { title: v })} />
                <Input label="Line under it" value={p.line} onChange={(v) => setPromo(i, { line: v })} />
                <Input label="Link (a site page or https)" placeholder="/group-tours/kasol" value={p.link} onChange={(v) => setPromo(i, { link: v })} />
                <Input label="Code to show (optional)" value={p.code} onChange={(v) => setPromo(i, { code: v.toUpperCase() })} />
                <Input label="Starts" type="date" value={p.from} onChange={(v) => setPromo(i, { from: v })} />
                <Input label="Ends" type="date" value={p.to} onChange={(v) => setPromo(i, { to: v })} />
              </div>
              <ImageField value={p.image ?? {}} onChange={(image) => setPromo(i, { image })} category="promo" label="Picture (optional)" />
              <div className="flex items-center gap-4">
                <Check label="Switched on" checked={p.on} onChange={(on) => setPromo(i, { on })} />
                <button type="button" onClick={() => setPromos((list) => list.filter((_, j) => j !== i))} className="ml-auto text-[12px] font-semibold text-paper-text-faint hover:text-danger">
                  Remove
                </button>
              </div>
            </div>
          ))}
          <div className="flex flex-wrap items-center gap-3">
            <button type="button" onClick={() => setPromos((list) => [...list, { title: "", line: "", link: "", code: "", from: "", to: "", image: null, on: false }])} className="text-[12.5px] font-bold text-accent-deep">
              + Add a promo
            </button>
            <button type="button" onClick={savePromos} className="ml-auto rounded-lg bg-accent px-4 py-2 text-[13px] font-bold text-white disabled:opacity-60">
              {busy ? "Saving…" : "Save promos"}
            </button>
          </div>
          {promoMsg && <p className={`text-[12.5px] font-semibold ${promoMsg.ok ? "text-accent-deep" : "text-danger"}`}>{promoMsg.text}</p>}
        </fieldset>
      </section>
    </div>
  );
}
