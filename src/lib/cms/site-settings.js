import "server-only";

import { cache } from "react";
import { listRecords, upsertBy } from "@/lib/cms/records";
import { cleanSiteSettings, mergeSiteSettings } from "@/lib/site-settings-shared";
import { seal, secretsKey, unseal } from "@/lib/partners/techyaadi-shared";

/**
 * Site settings saved in admin (Settings → Site settings). Nothing saved
 * means the coded values in lib/site.js. A database that can't be reached
 * also falls back to them, so a settings outage never takes the site down.
 */
export const SITE_SETTINGS = "siteSettings";

/**
 * Keys typed into Settings → Tracking that must never reach a browser or the
 * public repo. Each is sealed with YAADIGO_SECRETS_KEY and is write-only: a
 * new value replaces the old, "clear" removes it, and the form only ever
 * learns whether one is set.
 */
export const SECRET_FIELDS = {
  metaCapiToken: { label: "Meta Conversions API token", pattern: /^[A-Za-z0-9_-]{20,500}$/ },
  googleAdsDeveloperToken: { label: "Google Ads developer token", pattern: /^[A-Za-z0-9_-]{10,100}$/ },
  googleAdsClientId: { label: "Google OAuth client ID", pattern: /^[\w.-]{10,150}\.apps\.googleusercontent\.com$/ },
  googleAdsClientSecret: { label: "Google OAuth client secret", pattern: /^[\w-]{10,100}$/ },
  googleAdsRefreshToken: { label: "Google OAuth refresh token", pattern: /^[\w./-]{20,600}$/ },
  // Online payments. Keys in the server's environment, if any, win over these.
  razorpayKeyId: { label: "Razorpay key id", pattern: /^rzp_(test|live)_[A-Za-z0-9]{8,40}$/ },
  razorpayKeySecret: { label: "Razorpay key secret", pattern: /^[A-Za-z0-9]{12,64}$/ },
  razorpayWebhookSecret: { label: "Razorpay webhook secret", pattern: /^[\x21-\x7e]{8,128}$/ },
};

export const getSiteSettings = cache(async function getSiteSettings() {
  const rows = await listRecords(SITE_SETTINGS).catch(() => []);
  const saved = rows.find((row) => row.key === "main");
  const secrets = rows.find((row) => row.key === "secrets");
  return {
    ...mergeSiteSettings(saved),
    edited: Boolean(saved),
    updatedAt: saved?.updatedAt ?? null,
    // Only whether each is set. The values never leave the server.
    secretsSet: Object.fromEntries(Object.keys(SECRET_FIELDS).map((k) => [k, Boolean(secrets?.[k])])),
  };
});

export class SettingsError extends Error {}

export async function saveSiteSettings(input, { by } = {}) {
  const { settings, error } = cleanSiteSettings(input ?? {});
  if (error) throw new SettingsError(error);
  const patch = {};
  const clear = new Set(Array.isArray(input?.clearSecrets) ? input.clearSecrets : []);
  for (const [field, { label, pattern }] of Object.entries(SECRET_FIELDS)) {
    const value = typeof input?.secrets?.[field] === "string" ? input.secrets[field].trim() : "";
    if (clear.has(field)) patch[field] = null;
    else if (value) {
      if (!pattern.test(value)) throw new SettingsError(`That ${label} doesn't look right.`);
      const key = secretsKey();
      if (!key) throw new SettingsError(`The server has no secrets key (YAADIGO_SECRETS_KEY), so the ${label} can't be stored safely yet.`);
      patch[field] = seal(value, key);
    }
  }
  if (Object.keys(patch).length) await upsertBy(SITE_SETTINGS, "key", "secrets", { key: "secrets", ...patch });
  await upsertBy(SITE_SETTINGS, "key", "main", {
    key: "main",
    ...settings,
    updatedAt: new Date().toISOString(),
    updatedBy: by ?? null,
  });
  const secrets = (await listRecords(SITE_SETTINGS)).find((row) => row.key === "secrets");
  return { ...settings, secretsSet: Object.fromEntries(Object.keys(SECRET_FIELDS).map((k) => [k, Boolean(secrets?.[k])])) };
}

/** One saved secret, unsealed, or null. Server use only. */
export async function readSecret(field) {
  try {
    const rows = await listRecords(SITE_SETTINGS);
    const sealed = rows.find((row) => row.key === "secrets")?.[field];
    const key = secretsKey();
    return sealed && key ? unseal(sealed, key) : null;
  } catch {
    return null;
  }
}

export const metaCapiToken = () => readSecret("metaCapiToken");
