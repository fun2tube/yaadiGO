import "server-only";

import webpush from "web-push";
import { listRecords, mutateBy, removeRecord, upsertBy } from "@/lib/cms/records";
import { SITE_SETTINGS } from "@/lib/cms/site-settings";
import { seal, secretsKey, unseal } from "@/lib/partners/techyaadi-shared";
import { SITE_URL } from "@/lib/site";

/**
 * Phone alerts for the installed admin app (Pankaj, Dec 18, 2026: "can we
 * set the app notifications there").
 *
 * Standard web push: each phone that taps "Turn on phone alerts" gives us a
 * subscription, kept per admin user. When a staff notification is created for
 * a user and its event is one of PUSH_EVENTS, every phone of that user gets
 * the same title and line as the bell, and tapping it opens the same record.
 *
 * The VAPID key pair is made on first use and kept in site settings: the
 * public half in the clear (browsers need it), the private half sealed with
 * YAADIGO_SECRETS_KEY like the other secrets. Without that key nothing is
 * stored and push stays off; the bell keeps working either way.
 */

export const PUSH_SUBSCRIPTIONS = "pushSubscriptions";

/**
 * Every bell row also goes to the phones its person turned alerts on for. The
 * events that reach the bell are already the ones worth a ping (see
 * NOTIFICATION_EVENTS), so a second list here would only drift. Partner agents
 * get theirs under the id `agent:<id>`, from their activity log.
 */
export const agentPushId = (agentId) => `agent:${agentId}`;

const VAPID_ROW = "vapid";
const SUBJECT = SITE_URL.startsWith("https://") ? SITE_URL : "https://yaadigo.com";

async function vapidRow() {
  return (await listRecords(SITE_SETTINGS)).find((row) => row.key === VAPID_ROW) ?? null;
}

/** The key pair, made once. Null when the server has no secrets key. */
export async function vapidKeys() {
  const key = secretsKey();
  if (!key) return null;
  let row = await vapidRow();
  if (!row?.publicKey) {
    await mutateBy(SITE_SETTINGS, "key", VAPID_ROW, async (existing) => {
      if (existing?.publicKey) return null; // another request made it first
      const pair = webpush.generateVAPIDKeys();
      return { key: VAPID_ROW, publicKey: pair.publicKey, privateKeySealed: seal(pair.privateKey, key) };
    });
    row = await vapidRow();
  }
  if (!row?.publicKey || !row.privateKeySealed) return null;
  return { publicKey: row.publicKey, privateKey: unseal(row.privateKeySealed, key) };
}

export async function publicVapidKey() {
  return (await vapidKeys())?.publicKey ?? null;
}

/** A browser's PushSubscription JSON, checked. Null if it isn't one. */
export function cleanSubscription(input) {
  const endpoint = String(input?.endpoint ?? "");
  const p256dh = String(input?.keys?.p256dh ?? "");
  const auth = String(input?.keys?.auth ?? "");
  if (!/^https:\/\/[^\s]{8,2000}$/.test(endpoint)) return null;
  if (!/^[A-Za-z0-9_-]{40,200}={0,2}$/.test(p256dh) || !/^[A-Za-z0-9_-]{8,64}={0,2}$/.test(auth)) return null;
  return { endpoint, keys: { p256dh, auth } };
}

const subKey = (userId, endpoint) => `${userId} ${endpoint}`;

export async function saveSubscription(userId, input, { device = "" } = {}) {
  const sub = cleanSubscription(input);
  if (!sub) return null;
  // One phone can carry the admin app and the partner app, which share one
  // browser subscription. So a row belongs to a person AND a phone.
  const rows = await listRecords(PUSH_SUBSCRIPTIONS);
  for (const old of rows.filter((r) => r.endpoint === sub.endpoint && r.userId === userId && !r.subKey)) {
    await removeRecord(PUSH_SUBSCRIPTIONS, old.id).catch(() => {});
  }
  return upsertBy(PUSH_SUBSCRIPTIONS, "subKey", subKey(userId, sub.endpoint), {
    subKey: subKey(userId, sub.endpoint),
    endpoint: sub.endpoint,
    userId,
    keys: sub.keys,
    device: String(device).slice(0, 120),
  });
}

export async function removeSubscription(userId, endpoint) {
  const rows = await listRecords(PUSH_SUBSCRIPTIONS);
  const row = rows.find((r) => r.endpoint === endpoint && r.userId === userId);
  if (row) await removeRecord(PUSH_SUBSCRIPTIONS, row.id);
  return Boolean(row);
}

export async function subscriptionsFor(userId) {
  return (await listRecords(PUSH_SUBSCRIPTIONS)).filter((r) => r.userId === userId);
}

/**
 * Send one alert to every phone the user turned alerts on for. Never throws:
 * a phone that is gone (404/410) is forgotten, anything else is logged
 * without the endpoint, and the bell row exists regardless.
 */
export async function pushToUser(userId, { title, body, href }) {
  try {
    const subs = await subscriptionsFor(userId);
    if (!subs.length) return 0;
    const keys = await vapidKeys();
    if (!keys) return 0;
    const payload = JSON.stringify({ title, body: body ?? "", href: href ?? "/admin" });
    const options = {
      vapidDetails: { subject: SUBJECT, publicKey: keys.publicKey, privateKey: keys.privateKey },
      TTL: 60 * 60 * 12,
      urgency: "high",
    };
    let sent = 0;
    await Promise.all(
      subs.map(async (sub) => {
        try {
          await webpush.sendNotification({ endpoint: sub.endpoint, keys: sub.keys }, payload, options);
          sent += 1;
        } catch (error) {
          if (error?.statusCode === 404 || error?.statusCode === 410) {
            await removeRecord(PUSH_SUBSCRIPTIONS, sub.id).catch(() => {});
          } else {
            console.warn("[push] send failed", error?.statusCode ?? String(error?.message ?? error).slice(0, 120));
          }
        }
      })
    );
    // Read by the deploy script's inspect stage: did the phones take it?
    console.info(`[push] ${sent} of ${subs.length} phones took "${String(title).split(" — ")[0].slice(0, 40)}"`);
    return sent;
  } catch (error) {
    console.warn("[push] skipped", String(error?.message ?? error).slice(0, 120));
    return 0;
  }
}
