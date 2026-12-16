#!/usr/bin/env node
/**
 * The background worker, as its own process (one container beside the app).
 *
 * It does no work itself: every minute it calls the app's cron endpoint,
 * which runs the outbox (messages, with retries and backoff), follow-ups and
 * the other timed jobs. Keeping the logic in the app means one code path,
 * whether the tick comes from here, Vercel cron or a server crontab.
 *
 * Env: APP_URL (e.g. http://app:3000), CRON_SECRET, WORKER_EVERY_SECONDS (60).
 */
const url = `${String(process.env.APP_URL ?? "http://localhost:3000").replace(/\/$/, "")}/api/cron/follow-ups`;
const secret = process.env.CRON_SECRET;
const every = Math.max(15, Number(process.env.WORKER_EVERY_SECONDS) || 60) * 1000;

if (!secret) {
  console.error("[worker] CRON_SECRET is not set; refusing to start.");
  process.exit(1);
}

let running = false;
async function tick() {
  if (running) return; // never overlap our own runs
  running = true;
  try {
    const res = await fetch(url, { headers: { Authorization: `Bearer ${secret}` }, signal: AbortSignal.timeout(55000) });
    const body = await res.text();
    if (!res.ok) console.error(`[worker] ${res.status} ${body.slice(0, 300)}`);
    else console.info(`[worker] ok ${body.slice(0, 300)}`);
  } catch (error) {
    console.error(`[worker] tick failed: ${error.message}`);
  } finally {
    running = false;
  }
}

let stopping = false;
for (const signal of ["SIGINT", "SIGTERM"]) {
  process.on(signal, () => {
    stopping = true;
    console.info("[worker] stopping");
    process.exit(0);
  });
}

console.info(`[worker] calling ${url} every ${every / 1000}s`);
await tick();
setInterval(() => {
  if (!stopping) tick();
}, every);
