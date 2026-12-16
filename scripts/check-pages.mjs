#!/usr/bin/env node
/**
 * Every page loads and every link on it goes somewhere: `npm run check:pages`.
 *
 * Starts from the traveller home page, the admin and the partner app, follows
 * every same-site link it finds, and lists any page that answers 404, 500 or
 * shows the "moved on" page. Run it against a local server with sample data:
 *
 *   npm run dev            (or npm run build && npm start)
 *   npm run check:pages    (another terminal)
 *
 * It signs in as the admin from .env.local (ADMIN_EMAIL or info@yaadigo.com,
 * ADMIN_PASSWORD) and as the sample partner from `npm run db:seed-sample`.
 * It only reads pages: no forms are sent and API routes are skipped.
 * Refuses anything but a local server.
 */

import { readFileSync, existsSync } from "node:fs";

function loadEnvLocal() {
  if (!existsSync(".env.local")) return;
  for (const line of readFileSync(".env.local", "utf8").split(/\r?\n/)) {
    const match = line.match(/^([A-Z_][A-Z0-9_]*)=(.*)$/);
    if (match && !process.env[match[1]]) process.env[match[1]] = match[2].trim().replace(/^["']|["']$/g, "");
  }
}

loadEnvLocal();
const BASE = (process.argv[2] ?? process.env.CHECK_BASE_URL ?? "http://localhost:3000").replace(/\/$/, "");
const LIMIT = Number(process.env.CHECK_LIMIT ?? 400);
if (!["localhost", "127.0.0.1"].includes(new URL(BASE).hostname)) {
  console.error(`Refusing to crawl ${BASE}: this check is for a local server only.`);
  process.exit(2);
}

// Leaving the area, signing out, files and API calls are not pages to check.
const SKIP = [/^\/api\//, /\/logout$/, /\.(pdf|png|jpe?g|webp|svg|ico|xml|txt|webmanifest|json)$/i, /^\/_next\//, /^\/pdf\//];

async function signIn(path, body, cookieName) {
  const res = await fetch(BASE + path, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body), redirect: "manual" });
  const cookie = (res.headers.getSetCookie?.() ?? []).map((c) => c.split(";")[0]).find((c) => c.startsWith(`${cookieName}=`));
  return res.ok && cookie ? cookie : null;
}

function linksIn(html) {
  const out = new Set();
  for (const m of html.matchAll(/<a\b[^>]*\shref="([^"]+)"/g)) {
    const href = m[1].replace(/&amp;/g, "&");
    if (!href.startsWith("/") || href.startsWith("//")) continue;
    const path = href.split("#")[0].split("?")[0].replace(/(.)\/$/, "$1");
    if (path && !SKIP.some((re) => re.test(path))) out.add(path);
  }
  return out;
}

async function crawl({ label, start, area, cookie }) {
  const seen = new Map([[start, "(start)"]]);
  const queue = [start];
  const problems = [];
  let checked = 0;
  while (queue.length && checked < LIMIT) {
    const path = queue.shift();
    checked++;
    let res;
    try {
      res = await fetch(BASE + path, { headers: cookie ? { cookie } : {}, redirect: "manual" });
    } catch (error) {
      problems.push({ path, from: seen.get(path), why: `no answer (${error.cause?.code ?? error.message})` });
      continue;
    }
    if (res.status >= 300 && res.status < 400) {
      const to = new URL(res.headers.get("location") ?? "/", BASE).pathname;
      if (/\/login$/.test(to) && path !== to) problems.push({ path, from: seen.get(path), why: `sent to sign-in (${to})` });
      else if (!seen.has(to) && to.startsWith(area)) {
        seen.set(to, path);
        queue.push(to);
      }
      continue;
    }
    let html = "";
    try {
      html = res.headers.get("content-type")?.includes("text/html") ? await res.text() : "";
    } catch (error) {
      problems.push({ path, from: seen.get(path), why: `answer cut off (${error.message})` });
      continue;
    }
    // Next marks its not-found page with this tag, also when it streams a 200.
    const notFound = html.includes('<meta name="next-error" content="not-found"');
    if (res.status >= 400 || notFound) {
      problems.push({ path, from: seen.get(path), why: res.status >= 400 ? `HTTP ${res.status}` : "shows the not-found page" });
      continue;
    }
    for (const link of linksIn(html)) {
      if (!link.startsWith(area) || seen.has(link)) continue;
      seen.set(link, path);
      queue.push(link);
    }
  }
  const capped = queue.length > 0 ? ` (stopped at ${LIMIT}; ${queue.length} not checked)` : "";
  console.log(`\n${label}: ${checked} pages checked${capped}, ${problems.length} problem${problems.length === 1 ? "" : "s"}`);
  for (const p of problems) console.log(`  ✗ ${p.path}  ${p.why}  (linked from ${p.from})`);
  return problems.length;
}

async function main() {
  console.log(`Checking pages on ${BASE}`);
  let failures = 0;

  failures += await crawl({ label: "Traveller site", start: "/", area: "/", cookie: null });

  const adminCookie = await signIn(
    "/api/admin/login",
    { email: process.env.ADMIN_EMAIL || "info@yaadigo.com", password: process.env.ADMIN_PASSWORD },
    "yaadigo_admin",
  );
  if (adminCookie) failures += await crawl({ label: "Admin", start: "/admin", area: "/admin", cookie: adminCookie });
  else console.log("\nAdmin: skipped, couldn't sign in (check ADMIN_PASSWORD in .env.local, or two-step sign-in is on).");

  const partnerCookie = await signIn("/api/partner/login", { email: "peak@example.test", password: "partner-demo-123" }, "yaadigo_partner");
  if (partnerCookie) failures += await crawl({ label: "Partner app", start: "/partner", area: "/partner", cookie: partnerCookie });
  else console.log("\nPartner app: skipped, couldn't sign in (run npm run db:seed-sample first).");

  console.log(failures ? `\n${failures} problem${failures === 1 ? "" : "s"} found.` : "\nEvery page loaded.");
  process.exit(failures ? 1 : 0);
}

main().catch((error) => {
  console.error(error.message);
  process.exit(2);
});
