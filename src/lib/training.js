import "server-only";

import { listRecords, upsertBy } from "@/lib/cms/records";
import { SITE_SETTINGS } from "@/lib/cms/site-settings";
import { cleanTrainingLinks } from "@/lib/training-shared";

const TRAINING_ROW = "training";

/** The YouTube link saved for each training video, by id. Empty when none. */
export async function getTrainingLinks() {
  const rows = await listRecords(SITE_SETTINGS).catch(() => []);
  return rows.find((row) => row.key === TRAINING_ROW)?.links ?? {};
}

export class TrainingError extends Error {}

/** Replace every link at once, as the admin form sends them all. */
export async function saveTrainingLinks(input, { by } = {}) {
  const { links, error } = cleanTrainingLinks(input ?? {});
  if (error) throw new TrainingError(error);
  await upsertBy(SITE_SETTINGS, "key", TRAINING_ROW, {
    key: TRAINING_ROW,
    links,
    updatedAt: new Date().toISOString(),
    updatedBy: by ?? null,
  });
  return links;
}
