import "server-only";

import { listRecords, upsertBy } from "@/lib/cms/records";
import { normalizeLeadSettings } from "@/lib/marketplace/leads-shared";

/**
 * The lead market's settings, saved by admin (Partners → Lead settings).
 * Nothing saved means the defaults in leads-shared.js: pack prices empty,
 * 1 credit a lead, 3 buyers a lead, 48 hours to report a bad lead, and every
 * lead checked by a person before it is sold.
 */
export const LEAD_SETTINGS = "leadSettings";

export async function getLeadSettings() {
  const rows = await listRecords(LEAD_SETTINGS).catch(() => []);
  const saved = rows.find((row) => row.key === "main");
  return { ...normalizeLeadSettings(saved ?? {}), edited: Boolean(saved) };
}

export async function saveLeadSettings(input, { by } = {}) {
  const clean = normalizeLeadSettings(input ?? {});
  await upsertBy(LEAD_SETTINGS, "key", "main", { key: "main", ...clean, updatedByName: by ?? null });
  return clean;
}
