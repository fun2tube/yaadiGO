"use client";

import { useEffect } from "react";

// Registers public/sw.js in production builds only, so local development never
// serves a stale script from a worker left over from an earlier run.
//
// It also keeps Chrome's install prompt: `beforeinstallprompt` fires once per
// page load, often before the Install app button (components/install-app.js)
// has mounted, so it waits on window until the button asks for it.
export default function ServiceWorkerRegister() {
  useEffect(() => {
    const keep = (event) => {
      event.preventDefault();
      window.__ygInstallPrompt = event;
      window.dispatchEvent(new Event("yg-install-ready"));
    };
    window.addEventListener("beforeinstallprompt", keep);
    if (process.env.NODE_ENV === "production" && "serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js", { scope: "/" }).catch(() => {});
    }
    return () => window.removeEventListener("beforeinstallprompt", keep);
  }, []);
  return null;
}
