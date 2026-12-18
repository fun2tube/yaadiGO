"use client";

import { useState } from "react";

const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

/** Working hours, the office pin and the incentive rule. */
export default function StaffRulesForm({ rules: initial, canEdit }) {
  const [rules, setRules] = useState(initial);
  const [status, setStatus] = useState("");
  const set = (patch) => setRules((r) => ({ ...r, ...patch }));
  const setOffice = (patch) => setRules((r) => ({ ...r, office: { ...r.office, ...patch } }));
  const setInc = (patch) => setRules((r) => ({ ...r, incentive: { ...r.incentive, ...patch } }));

  async function save(e) {
    e.preventDefault();
    setStatus("Saving…");
    const res = await fetch("/api/admin/staff/rules", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(rules) }).catch(() => null);
    const data = await res?.json().catch(() => ({}));
    if (res?.ok) {
      setRules(data.rules);
      setStatus("Saved.");
    } else setStatus(data?.message || "Couldn't save. Try again.");
  }

  function pinHere() {
    if (!("geolocation" in navigator)) return setStatus("This browser can't share a location.");
    setStatus("Reading this phone's location…");
    navigator.geolocation.getCurrentPosition(
      (p) => {
        setOffice({ lat: Math.round(p.coords.latitude * 1e6) / 1e6, lng: Math.round(p.coords.longitude * 1e6) / 1e6 });
        setStatus(`Pinned here, within about ${Math.round(p.coords.accuracy)} m. Save to keep it.`);
      },
      () => setStatus("The phone didn't share its location."),
      { enableHighAccuracy: true, timeout: 15000 }
    );
  }

  const field = "w-full rounded-xl border border-paper-line-strong bg-card px-3 py-2 text-[13px] text-paper-text disabled:opacity-70";
  const label = "text-[12px] font-semibold text-paper-text";
  const hint = "mt-0.5 text-[11.5px] text-paper-text-faint";

  return (
    <form onSubmit={save} className="flex max-w-[640px] flex-col gap-6">
      <fieldset disabled={!canEdit} className="flex flex-col gap-3">
        <legend className="mb-1 text-[14px] font-bold text-paper-text">Working hours</legend>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <label className="flex flex-col gap-1"><span className={label}>Work starts</span><input type="time" className={field} value={rules.workStart} onChange={(e) => set({ workStart: e.target.value })} /></label>
          <label className="flex flex-col gap-1"><span className={label}>Late after (min)</span><input type="number" min="0" className={field} value={rules.graceMinutes} onChange={(e) => set({ graceMinutes: e.target.value })} /></label>
          <label className="flex flex-col gap-1"><span className={label}>Full day (hours)</span><input type="number" min="1" step="0.5" className={field} value={rules.fullDayHours} onChange={(e) => set({ fullDayHours: e.target.value })} /></label>
          <label className="flex flex-col gap-1"><span className={label}>Half day under (h)</span><input type="number" min="0.5" step="0.5" className={field} value={rules.halfDayHours} onChange={(e) => set({ halfDayHours: e.target.value })} /></label>
        </div>
        <div>
          <span className={label}>Working days</span>
          <div className="mt-1 flex flex-wrap gap-1.5">
            {DAYS.map((d, i) => {
              const on = rules.workDays.includes(i);
              return (
                <button
                  key={d}
                  type="button"
                  aria-pressed={on}
                  onClick={() => set({ workDays: on ? rules.workDays.filter((x) => x !== i) : [...rules.workDays, i].sort() })}
                  className={`rounded-full border px-3 py-1.5 text-[12px] font-semibold ${on ? "border-ink bg-ink text-ink-text" : "border-paper-line-strong text-paper-text-muted"}`}
                >
                  {d}
                </button>
              );
            })}
          </div>
        </div>
      </fieldset>

      <fieldset disabled={!canEdit} className="flex flex-col gap-3">
        <legend className="mb-1 text-[14px] font-bold text-paper-text">Office location</legend>
        <p className={hint}>Office check-ins are compared with this pin. Stand in the office and tap the button, or type the map coordinates.</p>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <label className="flex flex-col gap-1"><span className={label}>Latitude</span><input inputMode="decimal" className={field} value={rules.office.lat ?? ""} onChange={(e) => setOffice({ lat: e.target.value })} /></label>
          <label className="flex flex-col gap-1"><span className={label}>Longitude</span><input inputMode="decimal" className={field} value={rules.office.lng ?? ""} onChange={(e) => setOffice({ lng: e.target.value })} /></label>
          <label className="flex flex-col gap-1"><span className={label}>Radius (m)</span><input type="number" min="50" className={field} value={rules.office.radiusMeters} onChange={(e) => setOffice({ radiusMeters: e.target.value })} /></label>
          <div className="flex items-end"><button type="button" onClick={pinHere} className="w-full rounded-xl border border-paper-line-strong px-3 py-2 text-[12.5px] font-bold text-paper-text">Pin where I am</button></div>
        </div>
      </fieldset>

      <fieldset disabled={!canEdit} className="flex flex-col gap-3">
        <legend className="mb-1 text-[14px] font-bold text-paper-text">Incentive rule</legend>
        <p className={hint}>Worked out for each person over the period you pick. Monthly targets are set per person in Team.</p>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <label className="flex flex-col gap-1">
            <span className={label}>Based on</span>
            <select className={field} value={rules.incentive.basis} onChange={(e) => setInc({ basis: e.target.value })}>
              <option value="booked">Sales booked</option>
              <option value="collected">Money collected</option>
            </select>
          </label>
          <label className="flex flex-col gap-1"><span className={label}>Percent of sales (%)</span><input type="number" min="0" max="100" step="0.1" className={field} value={rules.incentive.percent} onChange={(e) => setInc({ percent: e.target.value })} /></label>
          <label className="flex flex-col gap-1"><span className={label}>Per booking (₹)</span><input type="number" min="0" className={field} value={rules.incentive.perBooking} onChange={(e) => setInc({ perBooking: e.target.value })} /></label>
        </div>
        <label className="flex items-center gap-2 text-[13px] text-paper-text">
          <input type="checkbox" checked={rules.incentive.aboveTargetOnly} onChange={(e) => setInc({ aboveTargetOnly: e.target.checked })} />
          Pay only on sales above each person&apos;s target
        </label>
      </fieldset>

      {canEdit ? (
        <div className="flex items-center gap-3">
          <button type="submit" className="rounded-xl bg-ink px-5 py-2.5 text-[13px] font-bold text-ink-text">Save rules</button>
          <span role="status" className="text-[12.5px] text-paper-text-muted">{status}</span>
        </div>
      ) : (
        <p className={hint}>Only an admin can change these.</p>
      )}
    </form>
  );
}
