import "server-only";

import crypto from "node:crypto";
import { getSiteSettings, metaCapiToken } from "@/lib/cms/site-settings";
import { SITE_URL } from "@/lib/site";
import { normalisePhone } from "@/lib/analytics/conversions-shared";

const sha = (value) => crypto.createHash("sha256").update(value).digest("hex");

/** Meta wants phone as digits with country code and email lower-case, both hashed. */
export function hashedUser({ phone, email, fbc, fbp, ip, userAgent } = {}) {
  const user = {};
  const digits = normalisePhone(phone).replace("+", "");
  if (digits) user.ph = [sha(digits)];
  const mail = String(email ?? "").trim().toLowerCase();
  if (mail) user.em = [sha(mail)];
  // Browser ids and the click id are sent as they are; Meta says not to hash them.
  if (fbc) user.fbc = fbc;
  if (fbp) user.fbp = fbp;
  if (ip) user.client_ip_address = ip;
  if (userAgent) user.client_user_agent = userAgent;
  return user;
}

/**
 * Tell Meta about a lead or a paid booking from the server, so ad reporting
 * still sees it when the browser blocked the Pixel. Runs only on the live
 * site with a Pixel ID and a Conversions API token saved in Site settings;
 * anywhere else it does nothing. Never throws.
 */
export async function sendMetaEvent({ eventName, eventId, path = "/", phone, email, value, currency = "INR", browser = {} }, { env = process.env, fetcher = fetch } = {}) {
  try {
    if (env.NODE_ENV !== "production" || env.META_CAPI_OFF === "1") return { skipped: "not live" };
    const { seo } = await getSiteSettings();
    const token = await metaCapiToken();
    if (!seo.metaPixelId || !token) return { skipped: "not set up" };
    const body = {
      data: [
        {
          event_name: eventName,
          event_time: Math.floor(Date.now() / 1000),
          event_id: eventId,
          action_source: "website",
          event_source_url: `${SITE_URL}${path}`,
          user_data: hashedUser({ phone, email, ...browser }),
          ...(value ? { custom_data: { value, currency } } : {}),
        },
      ],
    };
    const res = await fetcher(`https://graph.facebook.com/v21.0/${seo.metaPixelId}/events?access_token=${encodeURIComponent(token)}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) console.error("[meta-capi] refused", res.status);
    return { ok: res.ok };
  } catch (error) {
    console.error("[meta-capi] not sent:", error?.message ?? error);
    return { error: true };
  }
}
