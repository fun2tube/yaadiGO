"use client";

import { useEffect, useState } from "react";

/**
 * "Phone alerts" switch in the bell panel (lib/crm/push.js).
 *
 * Per phone and per signed-in person: turning it on here asks this browser
 * for permission and subscribes it; turning it off unsubscribes this phone
 * only. New enquiries, booking requests and payments then arrive as phone
 * notifications, and tapping one opens the record.
 */

function keyBytes(base64) {
  const padded = (base64 + "=".repeat((4 - (base64.length % 4)) % 4)).replace(/-/g, "+").replace(/_/g, "/");
  const raw = atob(padded);
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
}

async function registration() {
  const existing = await navigator.serviceWorker.getRegistration("/");
  return existing ?? navigator.serviceWorker.register("/sw.js", { scope: "/" });
}

const supported = () =>
  typeof window !== "undefined" && "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;

export default function PhoneAlerts({ api = "/api/admin/push", what = "new enquiries, booking requests and payments", app = "YaadiGo Admin" }) {
  // checking | unsupported | blocked | off | on | working
  const [state, setState] = useState("checking");
  const [message, setMessage] = useState("");

  useEffect(() => {
    let live = true;
    (async () => {
      if (!supported()) return live && setState("unsupported");
      if (Notification.permission === "denied") return live && setState("blocked");
      const reg = await navigator.serviceWorker.getRegistration("/");
      const sub = reg ? await reg.pushManager.getSubscription() : null;
      if (!sub) return live && setState("off");
      // The phone's subscription may belong to the other app on it; ask
      // whether it is on for the person signed in here.
      const res = await fetch(`${api}?endpoint=${encodeURIComponent(sub.endpoint)}`);
      const data = await res.json().catch(() => ({}));
      if (live) setState(res.ok && data.thisPhone ? "on" : "off");
    })().catch(() => live && setState("off"));
    return () => {
      live = false;
    };
  }, [api]);

  async function turnOn() {
    setMessage("");
    setState("working");
    try {
      const permission = await Notification.requestPermission();
      if (permission !== "granted") {
        setState(permission === "denied" ? "blocked" : "off");
        return;
      }
      const response = await fetch(api);
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.message || "Phone alerts aren't available yet.");
      const reg = await registration();
      await navigator.serviceWorker.ready;
      const sub =
        (await reg.pushManager.getSubscription()) ??
        (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(data.publicKey) }));
      const saved = await fetch(api, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ subscription: sub.toJSON() }),
      });
      if (!saved.ok) throw new Error("This phone couldn't be set up. Try again.");
      setState("on");
    } catch (error) {
      setMessage(error?.message || "Couldn't turn alerts on. Try again.");
      setState("off");
    }
  }

  async function turnOff() {
    setMessage("");
    setState("working");
    try {
      const reg = await navigator.serviceWorker.getRegistration("/");
      const sub = reg ? await reg.pushManager.getSubscription() : null;
      if (sub) {
        // Only this person's alerts stop. The browser subscription stays, since
        // the other YaadiGo app on this phone may be using it.
        const res = await fetch(api, {
          method: "DELETE",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ endpoint: sub.endpoint }),
        });
        if (!res.ok) throw new Error("off failed");
      }
      setState("off");
    } catch {
      setState("on");
      setMessage("Couldn't turn alerts off. Try again.");
    }
  }

  const note = {
    checking: "Checking this phone…",
    unsupported: `This browser can't show alerts. On a phone, install the ${app} app from Chrome first.`,
    blocked: "Alerts are blocked for this site. Allow notifications in the browser's site settings, then come back.",
    off: `Get ${what} on this phone.`,
    on: "On for this phone. Tap an alert to open the record.",
    working: "One moment…",
  }[state];

  const canToggle = state === "on" || state === "off";

  return (
    <div className="flex items-center gap-3 border-b border-paper-line bg-paper-dim/60 px-4 py-2.5">
      <div className="min-w-0 flex-1">
        <p className="text-[12.5px] font-bold text-paper-text">Phone alerts</p>
        <p className="text-[11.5px] leading-snug text-paper-text-muted">{message || note}</p>
      </div>
      {canToggle && (
        <button
          type="button"
          role="switch"
          aria-checked={state === "on"}
          aria-label="Phone alerts"
          onClick={state === "on" ? turnOff : turnOn}
          className={`relative h-6 w-11 shrink-0 rounded-full transition-colors ${state === "on" ? "bg-accent" : "bg-paper-line"}`}
        >
          <span
            className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all ${state === "on" ? "left-[22px]" : "left-0.5"}`}
          />
        </button>
      )}
    </div>
  );
}
