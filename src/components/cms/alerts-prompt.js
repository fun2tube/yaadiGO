"use client";

import { useEffect, useState } from "react";
import { alertState, alertsAllowed, enableAlerts, isIos, sendTestAlert } from "@/components/cms/push-client";

/**
 * Full-screen "Allow notifications" screen, like a phone app's first open
 * (Pankaj, Dec 18: "it should ask the permission as other mobile apps does").
 * Shown after sign-in until this phone gets alerts for the person signed in.
 * Allow brings up the phone's own Allow / Don't allow popup at once (browsers
 * only show it after a tap), then a test alert arrives.
 *
 * Asked ONCE per phone, whatever the answer (Pankaj, Dec 22: it came back on
 * every open and refresh). After that the bell's Phone alerts row is the place
 * to turn them on. A phone that already allows notifications is never asked:
 * whoever signs in on it is signed up quietly.
 */
const ASKED = "yg-alerts-asked";
function answered() {
  try { return Boolean(localStorage.getItem(ASKED)); } catch { return false; }
}
function remember() {
  try { localStorage.setItem(ASKED, "1"); } catch { /* private mode: asked again next time */ }
}
export default function AlertsPrompt({ api, what, app }) {
  // hidden | off | blocked | ios | working | done
  const [state, setState] = useState("hidden");
  const [error, setError] = useState("");

  useEffect(() => {
    let live = true;
    alertState(api)
      .then((s) => {
        if (!live) return;
        if (s === "off" && alertsAllowed()) {
          remember();
          return enableAlerts(api);
        }
        if (answered()) return;
        if (s === "off" || s === "blocked") setState(s);
        else if (s === "unsupported" && isIos()) setState("ios");
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [api]);

  if (state === "hidden") return null;

  async function turnOn() {
    setError("");
    setState("working");
    remember();
    try {
      const next = await enableAlerts(api);
      if (next === "on") {
        await sendTestAlert(api).catch(() => 0);
        setState("done");
      } else setState(next);
    } catch (e) {
      setError(e?.message || "Couldn't turn alerts on. Try again.");
      setState("off");
    }
  }

  const later = () => {
    remember();
    setState("hidden");
  };

  const text = {
    off: `Turn on phone alerts for ${what}. They arrive even when ${app} is closed.`,
    working: "Tap Allow when your phone asks…",
    blocked: isIos()
      ? "Notifications are off for this app. Open iPhone Settings, then Notifications, find YaadiGo and turn Allow Notifications on."
      : "Notifications are blocked. Open phone Settings, then Apps, then the YaadiGo app (or Chrome), then Notifications, and turn them on. Or tap the lock icon in Chrome's address bar, then Permissions, then Notifications, Allow.",
    ios: `On iPhone, alerts work from the Home Screen app: tap Share, then Add to Home Screen, open ${app} from there and sign in.`,
    done: "Alerts are on. A test alert is on its way to this phone.",
  }[state];

  return (
    <div role="dialog" aria-modal="true" aria-labelledby="alerts-title" className="fixed inset-0 z-[60] flex items-end justify-center bg-[#00390a]/60 backdrop-blur-sm sm:items-center">
      <div className="pb-safe w-full max-w-md rounded-t-[28px] bg-paper px-6 pb-8 pt-7 text-center shadow-2xl sm:rounded-[28px]">
        <span className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-accent-soft text-accent-deep">
          <svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
            <path d="M6 8a6 6 0 1 1 12 0c0 7 3 9 3 9H3s3-2 3-9" />
            <path d="M10.3 21a1.94 1.94 0 0 0 3.4 0" />
          </svg>
        </span>
        <h2 id="alerts-title" className="mt-4 font-display text-[24px] font-bold text-paper-text">
          {state === "done" ? "Alerts are on" : state === "blocked" ? "Notifications are blocked" : "Allow notifications"}
        </h2>
        <p className="mt-2 text-[14px] leading-relaxed text-paper-text-muted">{error || text}</p>
        {state === "off" && (
          <button type="button" onClick={turnOn} className="mt-6 w-full rounded-full bg-accent py-3.5 text-[15px] font-bold text-white">
            Allow
          </button>
        )}
        {state === "working" && <p className="mt-6 text-[13px] font-semibold text-paper-text">One moment…</p>}
        {state === "done" ? (
          <button type="button" onClick={() => setState("hidden")} className="mt-6 w-full rounded-full bg-accent py-3.5 text-[15px] font-bold text-white">
            Done
          </button>
        ) : (
          state !== "working" && (
            <button type="button" onClick={later} className="mt-3 w-full py-2 text-[13px] font-semibold text-paper-text-muted">
              Not now
            </button>
          )
        )}
      </div>
    </div>
  );
}
