import "server-only";

import crypto from "node:crypto";
import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import { visits } from "@/db/schema";
import { listRecords, updateRecord, upsertBy } from "@/lib/cms/records";
import { getSiteSettings, readSecret } from "@/lib/cms/site-settings";
import { sendMetaEvent } from "@/lib/analytics/meta-capi";
import { adConsentGiven, googleClickConversion, normaliseEmail, normalisePhone, refusedIndexes } from "@/lib/analytics/conversions-shared";

/**
 * Report leads and paid bookings back to the ad platforms, from the server,
 * so ad reporting still sees them when a browser blocked the tags.
 *
 *   lead           a new enquiry from the website → Meta "Lead"
 *   verified_lead  the desk checked it by WhatsApp or call → Google Ads
 *   purchase       a booking paid online → Meta "Purchase" and Google Ads
 *
 * Meta is told at once. Google Ads conversions are queued in adConversions
 * and uploaded by the cron (runAdConversions), so a Google outage never slows
 * a form or a payment, and a refused upload is visible and retried.
 *
 * Nothing is sent for a visitor who didn't accept cookies, and nothing is
 * sent from a laptop or test server: both senders run only when
 * NODE_ENV is production and the IDs and keys are saved in Site settings.
 */
export const AD_CONVERSIONS = "adConversions";
const MAX_ATTEMPTS = 5;

const sha = (value) => crypto.createHash("sha256").update(value).digest("hex");

async function visitClicks(visitId) {
  const db = getDb();
  if (!db || !visitId) return null;
  try {
    const [row] = await db
      .select({ clickIds: visits.clickIds, startedAt: visits.startedAt, adConsent: visits.adConsent })
      .from(visits)
      .where(eq(visits.id, visitId))
      .limit(1);
    return row ?? null;
  } catch {
    return null;
  }
}

/** The visitor's own browser details, only when the request came from them. */
async function browserDetails() {
  try {
    const { cookies, headers } = await import("next/headers");
    const jar = await cookies();
    const h = await headers();
    return {
      consent: jar.get("yg_consent")?.value || undefined,
      fbp: jar.get("_fbp")?.value || undefined,
      fbc: jar.get("_fbc")?.value || undefined,
      ip: (h.get("x-forwarded-for") ?? "").split(",")[0].trim() || undefined,
      userAgent: h.get("user-agent")?.slice(0, 400) || undefined,
    };
  } catch {
    return {};
  }
}

/** Hashed contact details for the browser's dataLayer (Google enhanced conversions). */
export function browserUserData({ email, phone } = {}) {
  const data = {};
  const mail = normaliseEmail(email);
  const tel = normalisePhone(phone);
  if (mail) data.sha256_email_address = sha(mail);
  if (tel) data.sha256_phone_number = sha(tel);
  return data;
}

export async function recordConversion({ kind, ref, visitId, phone, email, value = 0, path = "/", fromVisitor = false }) {
  try {
    const visit = await visitClicks(visitId);
    const { consent, ...browser } = fromVisitor ? await browserDetails() : {};
    if (!adConsentGiven({ cookie: consent, visitConsent: visit?.adConsent })) return;
    const clicks = visit?.clickIds ?? {};
    const clickAt = visit?.startedAt ? new Date(visit.startedAt).toISOString() : null;

    if (kind === "lead" || kind === "purchase") {
      // Without the Pixel's own _fbc cookie, build it from the ad click.
      if (!browser.fbc && clicks.fbclid && clickAt) browser.fbc = `fb.1.${Date.parse(clickAt)}.${clicks.fbclid}`;
      await sendMetaEvent({
        eventName: kind === "lead" ? "Lead" : "Purchase",
        eventId: `${kind === "lead" ? "lead" : "booking"}-${ref}`,
        path,
        phone,
        email,
        value,
        browser,
      });
    }

    if ((kind === "verified_lead" || kind === "purchase") && (clicks.gclid || clicks.gbraid || clicks.wbraid)) {
      const key = `${kind}-${ref}`;
      const existing = (await listRecords(AD_CONVERSIONS)).find((row) => row.key === key);
      if (!existing) {
        const mail = normaliseEmail(email);
        const tel = normalisePhone(phone);
        await upsertBy(AD_CONVERSIONS, "key", key, {
          key,
          kind,
          ref,
          platform: "google",
          clickIds: { gclid: clicks.gclid, gbraid: clicks.gbraid, wbraid: clicks.wbraid },
          clickAt,
          conversionAt: new Date().toISOString(),
          value: Math.max(0, Math.round(Number(value) || 0)),
          currency: "INR",
          emailHash: mail ? sha(mail) : null,
          phoneHash: tel ? sha(tel) : null,
          status: "queued",
          attempts: 0,
        });
      }
    }
  } catch (error) {
    // Reporting to ad platforms must never break a lead or a payment.
    console.error("[conversions] not recorded:", error?.message ?? error);
  }
}

async function googleAccessToken(fetcher) {
  const [clientId, clientSecret, refreshToken] = await Promise.all([
    readSecret("googleAdsClientId"),
    readSecret("googleAdsClientSecret"),
    readSecret("googleAdsRefreshToken"),
  ]);
  if (!clientId || !clientSecret || !refreshToken) return null;
  const res = await fetcher("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ client_id: clientId, client_secret: clientSecret, refresh_token: refreshToken, grant_type: "refresh_token" }),
    signal: AbortSignal.timeout(8000),
  });
  if (!res.ok) throw new Error(`Google sign-in refused (${res.status})`);
  return (await res.json()).access_token ?? null;
}

/** Upload queued Google Ads conversions. Called by the cron. */
export async function runAdConversions({ env = process.env, fetcher = fetch, limit = 50 } = {}) {
  if (env.NODE_ENV !== "production" || env.GOOGLE_ADS_OFF === "1") return { skipped: "not live" };
  const { seo } = await getSiteSettings();
  const developerToken = await readSecret("googleAdsDeveloperToken");
  if (!seo.googleAdsCustomerId || !developerToken) return { skipped: "not set up" };

  const due = (await listRecords(AD_CONVERSIONS))
    .filter((row) => row.platform === "google" && (row.status === "queued" || (row.status === "failed" && (row.attempts ?? 0) < MAX_ATTEMPTS)))
    .slice(0, limit);
  if (!due.length) return { sent: 0 };

  const ready = [];
  for (const row of due) {
    const conversion = googleClickConversion(row, seo);
    if (conversion) ready.push({ row, conversion });
    else await updateRecord(AD_CONVERSIONS, row.id, { status: "skipped", error: "No usable click, action or date." });
  }
  if (!ready.length) return { sent: 0 };

  const token = await googleAccessToken(fetcher);
  if (!token) return { skipped: "not set up" };
  const res = await fetcher(
    `https://googleads.googleapis.com/${seo.googleAdsApiVersion}/customers/${seo.googleAdsCustomerId}:uploadClickConversions`,
    {
      method: "POST",
      headers: {
        authorization: `Bearer ${token}`,
        "developer-token": developerToken,
        "content-type": "application/json",
        ...(seo.googleAdsLoginCustomerId ? { "login-customer-id": seo.googleAdsLoginCustomerId } : {}),
      },
      body: JSON.stringify({ conversions: ready.map((r) => r.conversion), partialFailure: true }),
      signal: AbortSignal.timeout(15000),
    }
  );
  const body = await res.json().catch(() => ({}));
  const now = new Date().toISOString();
  if (!res.ok) {
    const error = String(body?.error?.message ?? `Google Ads refused (${res.status})`).slice(0, 200);
    for (const { row } of ready) await updateRecord(AD_CONVERSIONS, row.id, { status: "failed", attempts: (row.attempts ?? 0) + 1, error, triedAt: now });
    return { sent: 0, failed: ready.length, error };
  }
  const refused = refusedIndexes(body.partialFailureError);
  let sent = 0;
  for (const [i, { row }] of ready.entries()) {
    if (refused.has(i)) {
      await updateRecord(AD_CONVERSIONS, row.id, { status: "failed", attempts: (row.attempts ?? 0) + 1, error: refused.get(i), triedAt: now });
    } else {
      sent += 1;
      await updateRecord(AD_CONVERSIONS, row.id, { status: "uploaded", attempts: (row.attempts ?? 0) + 1, error: null, sentAt: now });
    }
  }
  return { sent, failed: refused.size };
}
