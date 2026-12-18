/*
 * YaadiGo service worker: installable app plus an offline page.
 *
 * Deliberately small. It never caches a page or an API answer, because pages
 * here show seats, prices, bookings and leads that must be current, and the
 * partner and admin screens hold private data. It caches only the offline
 * page and the build's fingerprinted static files, which never change.
 *
 * It also shows the admin's phone alerts (lib/crm/push.js): a push carries a
 * title, a line and the admin page to open, and tapping the alert opens it.
 */
const VERSION = "yg-v5";
const STATIC_CACHE = `${VERSION}-static`;
const OFFLINE_URL = "/offline";

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(STATIC_CACHE)
      .then((cache) => cache.add(new Request(OFFLINE_URL, { cache: "reload" })))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((key) => !key.startsWith(VERSION)).map((key) => caches.delete(key))))
      .then(() => self.clients.claim())
  );
});

function isFingerprinted(url) {
  return url.pathname.startsWith("/_next/static/") || url.pathname.startsWith("/brand/");
}

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin || url.pathname.startsWith("/api/")) return;

  if (request.mode === "navigate") {
    // Always the network; the offline page only when there is none.
    event.respondWith(fetch(request).catch(() => caches.match(OFFLINE_URL)));
    return;
  }

  if (isFingerprinted(url)) {
    event.respondWith(
      caches.open(STATIC_CACHE).then(async (cache) => {
        const hit = await cache.match(request);
        if (hit) return hit;
        const response = await fetch(request);
        if (response.ok) cache.put(request, response.clone());
        return response;
      })
    );
  }
});

self.addEventListener("push", (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = { title: event.data ? event.data.text() : "" };
  }
  const href = typeof data.href === "string" && data.href.startsWith("/") ? data.href : "/admin";
  event.waitUntil(
    self.registration.showNotification(data.title || "YaadiGo", {
      body: data.body || "",
      icon: "/brand/icon-192.png",
      badge: "/brand/badge-96.png",
      // Each alert sounds, even a second one about the same record.
      tag: `${href}#${Date.now()}`,
      renotify: true,
      vibrate: [120, 60, 120],
      data: { href },
    })
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const href = event.notification.data?.href || "/admin";
  const target = new URL(href, self.location.origin).href;
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((windows) => {
      // Open it in the app it belongs to: the partner app for /partner
      // alerts, the admin app for the rest.
      const app = new URL(target).pathname.startsWith("/partner") ? "/partner" : "/admin";
      const open = windows.find((w) => new URL(w.url).pathname.startsWith(app));
      if (open) return open.focus().then(() => open.navigate(target));
      return self.clients.openWindow(target);
    })
  );
});
