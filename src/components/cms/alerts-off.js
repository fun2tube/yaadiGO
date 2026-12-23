"use client";

import { useEffect, useState } from "react";
import { alertState, enableAlerts, isIos, sendTestAlert } from "@/components/cms/push-client";

const API = "/api/admin/push";

/**
 * A line on the Overview when this phone would stay silent. The full-screen
 * question is asked once only; after a "Not now", or when the phone's own
 * settings block it, nothing said that bookings and payments were not ringing
 * (Pankaj, Dec 23). Gone as soon as alerts are on. Phones only.
 */
export default function AlertsOff() {
  const [state, setState] = useState("hidden");
  const [error, setError] = useState("");

  useEffect(() => {
    if (!window.matchMedia("(pointer: coarse)").matches) return;
    let live = true;
    alertState(API)
      .then((s) => live && s !== "on" && setState(s === "unsupported" && !isIos() ? "hidden" : s))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, []);

  if (state === "hidden") return null;

  async function turnOn() {
    setError("");
    setState("working");
    try {
      const next = await enableAlerts(API);
      if (next === "on") await sendTestAlert(API).catch(() => 0);
      setState(next === "on" ? "done" : next);
    } catch (e) {
      setError(e?.message || "Couldn't turn alerts on. Try again.");
      setState("off");
    }
  }

  const text = {
    off: "New bookings and payments won't ring on this phone, even when the app is closed.",
    working: "Tap Allow when your phone asks.",
    blocked: "This phone is blocking them. Open phone Settings, Apps, YG Admin (or Chrome), Notifications, and turn them on. Then open this app again.",
    unsupported: "Tap Share, then Add to Home Screen, and open YG Admin from there.",
    done: "Alerts are on. A test alert is on its way to this phone.",
  }[state];

  return (
    <div role="status" className="flex items-center gap-3 rounded-2xl border border-warn/40 bg-sun-soft px-4 py-3">
      <div className="min-w-0 flex-1">
        <p className="text-[14px] font-bold text-paper-text">{state === "done" ? "Phone alerts are on" : "Phone alerts are off"}</p>
        <p className="text-[12.5px] leading-snug text-paper-text">{error || text}</p>
      </div>
      {state === "off" && (
        <button type="button" onClick={turnOn} className="min-h-11 shrink-0 rounded-xl bg-accent px-4 text-[13.5px] font-bold text-white">Turn on</button>
      )}
    </div>
  );
}
