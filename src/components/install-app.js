"use client";

import { useEffect, useState } from "react";

/**
 * "Install app" for the admin and partner apps.
 *
 * Chrome and Edge on Android fire `beforeinstallprompt` once a page is
 * installable; sw-register.js keeps that event on window (it can fire before
 * this button mounts), and a tap here shows the browser's own install sheet.
 * Browsers without that event (Safari on iPhone, Samsung Internet, Firefox)
 * get short steps for their own menu instead. Hidden once running installed.
 */
function standalone() {
  return window.matchMedia?.("(display-mode: standalone)").matches || window.navigator.standalone === true;
}

function browserSteps() {
  const ua = navigator.userAgent;
  if (/iPhone|iPad|iPod/i.test(ua)) return "In Safari, tap the Share button, then Add to Home Screen.";
  if (/SamsungBrowser/i.test(ua)) return "Tap the menu (three lines), then Add page to, then Home screen.";
  if (/Firefox/i.test(ua)) return "Tap the menu (three dots), then Install or Add to Home screen.";
  return "Tap the browser menu (three dots), then Install app or Add to Home screen.";
}

export default function InstallApp({ label = "Install app", className = "" }) {
  const [state, setState] = useState("hidden"); // hidden | ready | help
  const [prompt, setPrompt] = useState(null);

  useEffect(() => {
    if (standalone()) return;
    const sync = () => setPrompt(window.__ygInstallPrompt ?? null);
    // After mount, so the server HTML (no button) and the first render agree.
    const show = setTimeout(() => {
      sync();
      setState("ready");
    }, 0);
    window.addEventListener("yg-install-ready", sync);
    const done = () => setState("hidden");
    window.addEventListener("appinstalled", done);
    return () => {
      clearTimeout(show);
      window.removeEventListener("yg-install-ready", sync);
      window.removeEventListener("appinstalled", done);
    };
  }, []);

  if (state === "hidden") return null;

  async function install() {
    if (prompt) {
      prompt.prompt();
      const choice = await prompt.userChoice.catch(() => null);
      window.__ygInstallPrompt = null;
      setPrompt(null);
      if (choice?.outcome === "accepted") setState("hidden");
      return;
    }
    setState(state === "help" ? "ready" : "help");
  }

  return (
    <span className="relative inline-flex">
      <button
        type="button"
        onClick={install}
        className={
          className ||
          "inline-flex h-8 items-center gap-1.5 rounded-full bg-lime px-3 text-[12px] font-bold text-night shadow-sm"
        }
      >
        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" aria-hidden="true">
          <path d="M12 3v12m0 0-5-5m5 5 5-5M5 21h14" />
        </svg>
        {label}
      </button>
      {state === "help" && (
        <span
          role="status"
          className="absolute right-0 top-10 z-50 w-64 rounded-xl border border-paper-line bg-card p-3 text-left text-[12.5px] leading-snug text-paper-text shadow-lg"
        >
          {browserSteps()}
        </span>
      )}
    </span>
  );
}
