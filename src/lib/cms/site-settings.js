import "server-only";

import { cache } from "react";
import { listRecords, upsertBy } from "@/lib/cms/records";
import { cleanSiteSettings, mergeSiteSettings } from "@/lib/site-settings-shared";

/**
 * Site settings saved in admin (Settings → Site settings). Nothing saved
 * means the coded values in lib/site.js. A database that can't be reached
 * also falls back to them, so a settings outage never takes the site down.
 */
export const SITE_SETTINGS = "siteSettings";

export const getSiteSettings = cache(async function getSiteSettings() {
  const rows = await listRecords(SITE_SETTINGS).catch(() => []);
  const saved = rows.find((row) => row.key === "main");
  return { ...mergeSiteSettings(saved), edited: Boolean(saved), updatedAt: saved?.updatedAt ?? null };
});

export class SettingsError extends Error {}

export async function saveSiteSettings(input, { by } = {}) {
  const { settings, error } = cleanSiteSettings(input ?? {});
  if (error) throw new SettingsError(error);
  await upsertBy(SITE_SETTINGS, "key", "main", {
    key: "main",
    ...settings,
    updatedAt: new Date().toISOString(),
    updatedBy: by ?? null,
  });
  return settings;
}
