/**
 * Plain helpers for reporting leads and bookings back to the ad platforms
 * (lib/analytics/conversions.js does the sending). No server or browser APIs
 * here, so tests can cover them directly.
 */

/** Google and Meta both match on the address as the person typed it, cleaned the same way. */
export function normaliseEmail(email) {
  const mail = String(email ?? "").trim().toLowerCase();
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(mail)) return "";
  // Google's guidance: drop dots before the @ for Gmail addresses.
  const [user, domain] = mail.split("@");
  return domain === "gmail.com" || domain === "googlemail.com" ? `${user.replace(/\./g, "")}@${domain}` : mail;
}

/** E.164 with the plus. A bare 10-digit number is taken as Indian. */
export function normalisePhone(phone) {
  const digits = String(phone ?? "").replace(/\D/g, "");
  if (digits.length === 10) return `+91${digits}`;
  if (digits.length === 12 && digits.startsWith("91")) return `+${digits}`;
  if (digits.length >= 11 && digits.length <= 15) return `+${digits}`;
  return "";
}

/**
 * Leads and bookings go to the ad platforms only for a visitor who accepted
 * cookies: from their own browser's answer when the request is theirs, or
 * from the visit it came from (a payment confirmed by Razorpay later).
 */
export function adConsentGiven({ cookie, visitConsent } = {}) {
  if (cookie === "all") return true;
  if (cookie === "essential") return false;
  return visitConsent === true;
}

/** Clicks older than this can't be uploaded to Google Ads. */
export const GOOGLE_CLICK_DAYS = 90;

/** Google Ads wants "yyyy-mm-dd hh:mm:ss+05:30"; we report in India time. */
export function googleDateTime(iso) {
  const shifted = new Date(new Date(iso).getTime() + 330 * 60 * 1000).toISOString();
  return `${shifted.slice(0, 10)} ${shifted.slice(11, 19)}+05:30`;
}

/**
 * One queued conversion as Google Ads' ClickConversion, or null when it
 * can't be sent (no click id, no action set up, or the click is too old).
 */
export function googleClickConversion(row, settings) {
  const action = row.kind === "purchase" ? settings.googleAdsPurchaseActionId : settings.googleAdsLeadActionId;
  if (!action || !settings.googleAdsCustomerId) return null;
  const ids = row.clickIds ?? {};
  const key = ["gclid", "gbraid", "wbraid"].find((k) => ids[k]);
  if (!key) return null;
  if (row.clickAt && Date.parse(row.conversionAt) - Date.parse(row.clickAt) > GOOGLE_CLICK_DAYS * 86400000) return null;
  const conversion = {
    conversionAction: `customers/${settings.googleAdsCustomerId}/conversionActions/${action}`,
    conversionDateTime: googleDateTime(row.conversionAt),
    orderId: row.key,
    [key]: ids[key],
  };
  if (row.value > 0) {
    conversion.conversionValue = row.value;
    conversion.currencyCode = row.currency || "INR";
  }
  // Google takes hashed contact details only alongside a gclid.
  if (key === "gclid") {
    const identifiers = [];
    if (row.emailHash) identifiers.push({ hashedEmail: row.emailHash });
    if (row.phoneHash) identifiers.push({ hashedPhoneNumber: row.phoneHash });
    if (identifiers.length) conversion.userIdentifiers = identifiers;
  }
  return conversion;
}

/** Which of the sent conversions Google refused, by position, with its message. */
export function refusedIndexes(partialFailureError) {
  const refused = new Map();
  for (const detail of partialFailureError?.details ?? []) {
    for (const error of detail?.errors ?? []) {
      const at = (error?.location?.fieldPathElements ?? []).find((el) => el.fieldName === "conversions");
      if (Number.isInteger(at?.index)) refused.set(at.index, String(error.message ?? "refused").slice(0, 200));
    }
  }
  return refused;
}
