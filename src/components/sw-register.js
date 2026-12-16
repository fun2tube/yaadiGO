"use client";

import { useEffect } from "react";

// Registers public/sw.js in production builds only, so local development never
// serves a stale script from a worker left over from an earlier run.
export default function ServiceWorkerRegister() {
  useEffect(() => {
    if (process.env.NODE_ENV !== "production" || !("serviceWorker" in navigator)) return;
    navigator.serviceWorker.register("/sw.js", { scope: "/" }).catch(() => {});
  }, []);
  return null;
}
