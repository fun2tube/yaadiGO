"use client";

import { useEffect, useState } from "react";
import { alertState, enableAlerts, isIos, sendTestAlert } from "@/components/cms/push-client";

/**
 * "Phone alerts" row in the bell panel (lib/crm/push.js).
 *
 * Per phone and per signed-in person. Main alerts (leads, bookings, payments)
 * stay on once a phone is set up (Pankaj, Dec 18: "it should turned on all
 * the time"), so there is no off switch here, only a test button. The phone's
 * own settings can still silence them.
 */
export default function PhoneAlerts({ api = "/api/admin/push", what = "new enquiries, booking requests and payments", app = "YaadiGo Admin" }) {
  // checking | unsupported | blocked | off | on | working
  const [state, setState] = useState("checking");
  const [message, setMessage] = useState("");

  useEffect(() => {
    let live = true;
    alertState(api)
      .then((s) => live && setState(s))
      .catch(() => live && setState("off"));
    return () => {
      live = false;
    };
  }, [api]);

  async function turnOn() {
    setMessage("");
    setState("working");
    try {
      setState(await enableAlerts(api));
    } catch (error) {
      setMessage(error?.message || "Couldn't turn alerts on. Try again.");
      setState("off");
    }
  }

  async function test() {
    setMessage("Sending…");
    try {
      const sent = await sendTestAlert(api);
      setMessage(sent ? "Sent. It should show on this phone in a few seconds." : "No phone is set up for you yet.");
    } catch (error) {
      setMessage(error?.message || "Couldn't send a test alert.");
    }
  }

  const note = {
    checking: "Checking this phone…",
    unsupported: isIos()
      ? `On iPhone, add ${app} to your Home Screen first (Share, then Add to Home Screen), open it from there, and turn alerts on.`
      : `This browser can't show alerts. Open ${app} in Chrome and install it.`,
    blocked: "Alerts are blocked for this site. Allow notifications in the browser's site settings, then come back.",
    off: `Get ${what} on this phone, even when the app is closed.`,
    on: "On for this phone, even when the app is closed.",
    working: "One moment…",
  }[state];

  return (
    <div className="flex items-center gap-3 border-b border-paper-line bg-paper-dim/60 px-4 py-2.5">
      <div className="min-w-0 flex-1">
        <p className="text-[12.5px] font-bold text-paper-text">Phone alerts</p>
        <p className="text-[11.5px] leading-snug text-paper-text-muted">{message || note}</p>
      </div>
      {state === "off" && (
        <button type="button" onClick={turnOn} className="shrink-0 rounded-full bg-accent px-3 py-1.5 text-[12px] font-bold text-white">
          Turn on
        </button>
      )}
      {state === "on" && (
        <button type="button" onClick={test} className="shrink-0 rounded-full border border-paper-line-strong px-3 py-1.5 text-[12px] font-bold text-paper-text">
          Send test alert
        </button>
      )}
    </div>
  );
}
