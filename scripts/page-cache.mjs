// A 10-second page cache in front of Next, inside the app container.
//
// Why: every public page is rendered for every request (the root layout looks
// at the admin cookie), and on Dec 18 the server managed about 21 pages a
// second on one CPU core. A burst of visitors from an ad or a reel would queue
// behind that. With this, each public page is rendered at most once every
// 10 seconds and everyone else in that window gets the stored copy, while a
// fresh copy is made in the background.
//
// What is never stored or shared: anything but GET/HEAD, any request from
// signed-in staff (admin cookie), /admin, /api, /partner, /team, the private
// customer pages (/q/, /trip/, /my-trips, /saved, /plan, /chat), PDFs,
// anything with a status other than 200, and any response that sets a cookie.
// Ad-click tags (utm_*, fbclid, gclid...) don't split the cache when they are
// the only query parameters, so ad traffic shares one copy.
//
// PAGE_CACHE=0 turns storing off; requests still pass straight through.

import http from "node:http";

export const TTL_MS = 10_000;
export const STALE_MS = 60_000;
const MAX_BYTES = 64 * 1024 * 1024;
const MAX_ENTRY = 2 * 1024 * 1024;

const SKIP_PATH = /^\/(admin|api|partner|team|q\/|trip\/|my-trips|saved|plan|chat|pdf|_next\/image)(\/|$|\?)?/i;
const STAFF_COOKIE = /(^|;\s*)(yaadigo_admin|yaadigo_admin_mfa|__prerender_bypass)=/;
const TRACKING = /^(utm_[a-z_]+|fbclid|gclid|gbraid|wbraid|msclkid|ttclid|igshid|srsltid|_gl)$/i;
const HOP = new Set(["connection", "keep-alive", "transfer-encoding", "upgrade", "proxy-connection", "te", "trailer"]);

/** The part of the address that decides the page, or null when it must not be shared. */
export function cacheKey(req) {
  if (req.method !== "GET" && req.method !== "HEAD") return null;
  if (STAFF_COOKIE.test(req.headers.cookie ?? "")) return null;
  const url = new URL(req.url, "http://x");
  if (SKIP_PATH.test(url.pathname) || url.pathname.startsWith("/_next/static")) return null;
  const params = [...url.searchParams.entries()];
  const query = params.every(([k]) => TRACKING.test(k)) ? "" : url.search;
  const h = req.headers;
  return [
    h["x-forwarded-host"] ?? h.host ?? "",
    url.pathname + query,
    h.rsc ?? "",
    h["next-router-state-tree"] ?? "",
    h["next-router-prefetch"] ?? "",
    h["next-router-segment-prefetch"] ?? "",
    h["next-url"] ?? "",
  ].join("|");
}

export function createPageCache({ upstreamPort, enabled = true, now = () => Date.now() }) {
  const agent = new http.Agent({ keepAlive: true, maxSockets: 64 });
  const store = new Map(); // key -> { status, headers, body, at }
  const inflight = new Map(); // key -> Promise<entry|null>
  let bytes = 0;

  function remember(key, entry) {
    const old = store.get(key);
    if (old) { bytes -= old.body.length; store.delete(key); }
    store.set(key, entry);
    bytes += entry.body.length;
    while (bytes > MAX_BYTES && store.size) {
      const [k, v] = store.entries().next().value;
      store.delete(k);
      bytes -= v.body.length;
    }
  }

  function forwardHeaders(req, { identity = false } = {}) {
    const headers = { ...req.headers };
    for (const k of HOP) delete headers[k];
    if (identity) delete headers["accept-encoding"]; // one copy for everyone; the front server compresses
    return headers;
  }

  /** Fetch a page from Next in full, for storing. */
  function fetchWhole(req) {
    return new Promise((resolve) => {
      const up = http.request(
        { host: "127.0.0.1", port: upstreamPort, method: "GET", path: req.url, headers: forwardHeaders(req, { identity: true }), agent },
        (res) => {
          const chunks = [];
          let size = 0;
          res.on("data", (c) => { size += c.length; if (size <= MAX_ENTRY) chunks.push(c); });
          res.on("end", () => {
            const headers = { ...res.headers };
            for (const k of HOP) delete headers[k];
            delete headers["content-length"];
            resolve({ status: res.statusCode, headers, body: Buffer.concat(chunks), at: now(), complete: size <= MAX_ENTRY });
          });
          res.on("error", () => resolve(null));
        }
      );
      up.on("error", () => resolve(null));
      up.end();
    });
  }

  function storable(entry) {
    return entry && entry.complete && entry.status === 200 && !entry.headers["set-cookie"];
  }

  function refresh(key, req) {
    if (inflight.has(key)) return inflight.get(key);
    const p = fetchWhole(req).then((entry) => {
      inflight.delete(key);
      if (storable(entry)) remember(key, entry);
      return entry;
    });
    inflight.set(key, p);
    return p;
  }

  function send(res, req, entry, state) {
    res.writeHead(entry.status, { ...entry.headers, "content-length": entry.body.length, "x-page-cache": state });
    res.end(req.method === "HEAD" ? undefined : entry.body);
  }

  function pass(req, res) {
    const up = http.request(
      { host: "127.0.0.1", port: upstreamPort, method: req.method, path: req.url, headers: forwardHeaders(req), agent },
      (upRes) => {
        const headers = { ...upRes.headers };
        delete headers.connection;
        delete headers["keep-alive"];
        res.writeHead(upRes.statusCode, upRes.statusMessage, headers);
        upRes.pipe(res);
      }
    );
    up.on("error", () => {
      if (!res.headersSent) res.writeHead(502, { "content-type": "text/plain" });
      res.end("The site is restarting. Try again in a moment.");
    });
    req.pipe(up);
  }

  async function handle(req, res) {
    const key = enabled ? cacheKey(req) : null;
    if (!key) return pass(req, res);

    const hit = store.get(key);
    const age = hit ? now() - hit.at : Infinity;
    if (hit && age < TTL_MS) return send(res, req, hit, "HIT");
    if (hit && age < STALE_MS) {
      refresh(key, req);
      return send(res, req, hit, "STALE");
    }
    const entry = await refresh(key, req);
    if (!entry) {
      res.writeHead(502, { "content-type": "text/plain" });
      return res.end("The site is restarting. Try again in a moment.");
    }
    return send(res, req, entry, "MISS");
  }

  return { handle, store, size: () => store.size };
}
