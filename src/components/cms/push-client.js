"use client";

/**
 * Browser side of phone alerts (lib/crm/push.js), shared by the bell's
 * Phone alerts row and the sign-in banner. `api` is /api/admin/push or
 * /api/partner/push, so each app subscribes the person signed in there.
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

export const pushSupported = () =>
  typeof window !== "undefined" && "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;

/** Already allowed on this phone: signing up again needs no question. */
export const alertsAllowed = () => pushSupported() && Notification.permission === "granted";

/** Made with a key this server no longer uses, so its alerts would never arrive. */
function outdated(sub, publicKey) {
  const used = sub?.options?.applicationServerKey;
  if (!used) return false;
  const now = keyBytes(publicKey);
  const then = new Uint8Array(used);
  return then.length !== now.length || then.some((b, i) => b !== now[i]);
}

export const isIos = () => typeof navigator !== "undefined" && /iPhone|iPad|iPod/i.test(navigator.userAgent);

/** unsupported | blocked | off | on, for the person signed in to this app. */
export async function alertState(api) {
  if (!pushSupported()) return "unsupported";
  if (Notification.permission === "denied") return "blocked";
  const reg = await navigator.serviceWorker.getRegistration("/");
  const sub = reg ? await reg.pushManager.getSubscription() : null;
  if (!sub || Notification.permission !== "granted") return "off";
  // The phone's subscription may belong to the other app on it.
  const res = await fetch(`${api}?endpoint=${encodeURIComponent(sub.endpoint)}`);
  const data = await res.json().catch(() => ({}));
  return res.ok && data.thisPhone ? "on" : "off";
}

/** Ask permission, subscribe this phone, save it. Returns the new state. */
export async function enableAlerts(api) {
  const permission = await Notification.requestPermission();
  if (permission !== "granted") return permission === "denied" ? "blocked" : "off";
  const response = await fetch(api);
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.message || "Phone alerts aren't available yet.");
  const reg = await registration();
  await navigator.serviceWorker.ready;
  let current = await reg.pushManager.getSubscription();
  if (current && outdated(current, data.publicKey)) {
    await current.unsubscribe();
    current = null;
  }
  const sub =
    current ??
    (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(data.publicKey) }));
  const saved = await fetch(api, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ subscription: sub.toJSON() }),
  });
  if (!saved.ok) throw new Error("This phone couldn't be set up. Try again.");
  return "on";
}

/** Server sends a test alert to every phone of the signed-in person. */
export async function sendTestAlert(api) {
  const res = await fetch(`${api}/test`, { method: "POST" });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.message || "Couldn't send a test alert.");
  return data.sent ?? 0;
}
