"use client";

import { useCallback, useEffect, useState } from "react";
import { PLACE_LABELS } from "@/lib/crm/staff-shared";

const API = "/api/admin/attendance";
const PING_MS = 5 * 60 * 1000;

const time = (iso) =>
  iso ? new Date(iso).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit", timeZone: "Asia/Kolkata" }) : "";

/** The phone's location once, or null if it can't or won't say within 12 s. */
function locate() {
  return new Promise((resolve) => {
    if (!("geolocation" in navigator)) return resolve(null);
    navigator.geolocation.getCurrentPosition(
      (p) => resolve({ lat: p.coords.latitude, lng: p.coords.longitude, accuracy: p.coords.accuracy }),
      () => resolve(null),
      { enableHighAccuracy: true, timeout: 12000, maximumAge: 60000 }
    );
  });
}

/**
 * Check in and out for the day, from the admin app on any phone.
 * The phone's location is read only at check-in and check-out, and only once
 * the person has agreed to the notice below (asked the first time). Office
 * days are also compared with the office pin. There is no background
 * tracking; while the app is open a quiet ping every five minutes counts time
 * in the app.
 */
export default function CheckInCard() {
  const [state, setState] = useState({ loading: true });
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    try {
      const res = await fetch(API, { cache: "no-store" });
      if (!res.ok) throw new Error();
      const data = await res.json();
      setState({ loading: false, ...data });
    } catch {
      setState({ loading: false, failed: true });
    }
  }, []);

  useEffect(() => {
    const t = setTimeout(load, 0);
    return () => clearTimeout(t);
  }, [load]);

  const record = state.record;
  const working = Boolean(record?.checkInAt && !record?.checkOutAt);

  // Time in the app, while checked in and the app is on screen.
  useEffect(() => {
    if (!working) return;
    const send = () => {
      if (document.visibilityState === "visible") fetch(API, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "ping" }) }).catch(() => {});
    };
    const id = setInterval(send, PING_MS);
    document.addEventListener("visibilitychange", send);
    return () => {
      clearInterval(id);
      document.removeEventListener("visibilitychange", send);
    };
  }, [working]);

  async function act(action, mode) {
    setBusy(action === "in" ? mode : action);
    setError("");
    const location = state.locationConsent ? await locate() : null;
    try {
      const res = await fetch(API, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, mode, location }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) setError(data.message || "That didn't go through. Try again.");
      await load();
    } catch {
      setError("No connection. Try again.");
    } finally {
      setBusy("");
    }
  }

  async function consent(agree) {
    setBusy("consent");
    await fetch(API, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "consent", agree }) }).catch(() => {});
    await load();
    setBusy("");
  }

  if (state.loading) return <div className="h-[92px] animate-pulse rounded-2xl border border-paper-line bg-card" aria-hidden="true" />;
  if (state.failed) return null;

  const btn = "rounded-xl px-4 py-2.5 text-[13px] font-bold disabled:opacity-60";

  return (
    <section aria-labelledby="my-day" className="rounded-2xl border border-paper-line bg-card px-4 py-3.5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <h2 id="my-day" className="text-[13px] font-semibold text-paper-text">My day</h2>
          {!record?.checkInAt && <p className="mt-0.5 text-[12.5px] text-paper-text-muted">Not checked in yet. Work starts at {state.workStart}.</p>}
          {record?.checkInAt && (
            <p className="mt-0.5 text-[12.5px] text-paper-text-muted">
              {record.mode === "home" ? "Work from home" : "Office"} · in at {time(record.checkInAt)}
              {record.checkOutAt ? ` · out at ${time(record.checkOutAt)}` : ""}
              {record.place ? ` · ${PLACE_LABELS[record.place] ?? ""}` : ""}
            </p>
          )}
        </div>
        <div className="flex gap-2">
          {!record?.checkInAt && (
            <>
              <button type="button" onClick={() => act("in", "office")} disabled={Boolean(busy)} className={`${btn} bg-ink text-ink-text`}>
                {busy === "office" ? "Checking in…" : "Check in · Office"}
              </button>
              <button type="button" onClick={() => act("in", "home")} disabled={Boolean(busy)} className={`${btn} border border-paper-line-strong text-paper-text`}>
                {busy === "home" ? "Checking in…" : "Check in · WFH"}
              </button>
            </>
          )}
          {working && (
            <button type="button" onClick={() => act("out")} disabled={Boolean(busy)} className={`${btn} border border-paper-line-strong text-paper-text`}>
              {busy === "out" ? "Checking out…" : "Check out"}
            </button>
          )}
        </div>
      </div>
      {!state.locationConsent && !record?.checkOutAt && (
        <div className="mt-3 rounded-xl border border-paper-line-strong bg-paper-dim px-3 py-2.5">
          <p className="text-[12px] text-paper-text">
            YaadiGo records your phone&apos;s location at two moments only: when you check in and when you check out. Your manager sees those two
            points and, on office days, how far you were from the office. Nothing is tracked in between or after you check out.
          </p>
          <div className="mt-2 flex flex-wrap gap-2">
            <button type="button" onClick={() => consent(true)} disabled={Boolean(busy)} className={`${btn} bg-ink text-ink-text`}>
              I agree
            </button>
            <span className="self-center text-[11.5px] text-paper-text-faint">Until you agree, check-ins save no location.</span>
          </div>
        </div>
      )}
      {state.locationConsent && !record?.checkInAt && (
        <p className="mt-2 text-[11.5px] text-paper-text-faint">
          Your location is saved at check-in and check-out only. Your phone may ask to allow it.{" "}
          <button type="button" onClick={() => consent(false)} className="underline">Stop sharing</button>
        </p>
      )}
      {error && <p role="alert" className="mt-2 text-[12px] font-semibold text-danger">{error}</p>}
    </section>
  );
}
