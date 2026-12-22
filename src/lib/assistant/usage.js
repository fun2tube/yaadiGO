import "server-only";

import { mutateBy } from "@/lib/cms/records";
import { istDateKey } from "@/lib/crm/periods";

/**
 * How many messages each person may send the assistant in a day (India time).
 *
 * This is what keeps the AI bill bounded: people × limit × days is the most
 * it can ever answer. Kept in the database, so a deploy or restart does not
 * hand everyone a fresh allowance. Saving an entry costs nothing and never
 * counts, so nobody loses a filled-in card to the limit.
 */
const USAGE = "assistantUsage";
export const DEFAULT_DAILY_LIMIT = 50;

export function dailyLimit() {
  const n = Number(process.env.ASSISTANT_DAILY_LIMIT || DEFAULT_DAILY_LIMIT);
  return Number.isInteger(n) && n > 0 ? n : DEFAULT_DAILY_LIMIT;
}

/** Count one message. `ok: false` means today's are used up and nothing was counted. */
export async function takeMessage(userId, { now = new Date() } = {}) {
  const day = istDateKey(now);
  const limit = dailyLimit();
  let used = 0;
  const count = () =>
    mutateBy(USAGE, "userId", userId, async (current) => {
      used = current?.day === day ? current.count : 0;
      return used >= limit ? null : { day, count: used + 1 };
    });
  // Someone's very first two messages, landing together, both try to create
  // the row; the loser finds it on a second look.
  const row = await count().catch(count);
  return { ok: Boolean(row), left: row ? limit - used - 1 : 0, limit };
}

/** The AI failed to answer: that message shouldn't cost them one. */
export async function giveBack(userId, { now = new Date() } = {}) {
  const day = istDateKey(now);
  await mutateBy(USAGE, "userId", userId, async (current) =>
    current?.day === day && current.count > 0 ? { day, count: current.count - 1 } : null
  );
}
