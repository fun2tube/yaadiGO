"use client";

import { useSyncExternalStore } from "react";

// Saved trips live on the phone (localStorage), so saving needs no sign-in.
const KEY = "yg_saved";
const listeners = new Set();
const EMPTY = [];
let cache = null;

function read() {
  if (cache) return cache;
  try {
    const list = JSON.parse(localStorage.getItem(KEY) ?? "[]");
    cache = Array.isArray(list) ? list.filter((s) => typeof s === "string").slice(0, 100) : EMPTY;
  } catch {
    cache = EMPTY;
  }
  return cache;
}

function subscribe(fn) {
  listeners.add(fn);
  const onStorage = (e) => {
    if (e.key === KEY) {
      cache = null;
      fn();
    }
  };
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(fn);
    window.removeEventListener("storage", onStorage);
  };
}

export function useSavedTrips() {
  return useSyncExternalStore(subscribe, read, () => EMPTY);
}

/** Save or unsave; returns true when the trip is now saved. */
export function toggleSaved(slug) {
  const list = read();
  const next = list.includes(slug) ? list.filter((s) => s !== slug) : [slug, ...list].slice(0, 100);
  try {
    localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    // Private mode: the heart still flips for this page.
  }
  cache = next;
  listeners.forEach((fn) => fn());
  return next.includes(slug);
}
