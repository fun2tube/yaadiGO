import "server-only";

import { listRecords, upsertBy } from "@/lib/cms/records";
import { agentActivityLog } from "@/lib/partners/agents";
import { AGENT_NEWS, agentNewsHref } from "@/lib/partners/view";

/**
 * The partner app's bell. It reads the agent's activity log (the same rows as
 * the home screen's news), keeps only news for them, and counts as unread
 * whatever arrived after they last opened the bell.
 */
export const PARTNER_INBOX = "partnerInbox";

async function inboxRow(agentId) {
  return (await listRecords(PARTNER_INBOX)).find((r) => r.agentId === agentId) ?? null;
}

export function inboxItems(activity, { seenAt = null, readIds = [] } = {}) {
  const seen = seenAt ? new Date(seenAt).getTime() : 0;
  const readSet = new Set(readIds);
  return activity
    .filter((a) => AGENT_NEWS[a.type])
    .map((a) => {
      const at = new Date(a.at).toISOString();
      return {
        id: a.id,
        type: a.type,
        title: AGENT_NEWS[a.type].title,
        tone: AGENT_NEWS[a.type].tone,
        body: a.note ?? null,
        href: agentNewsHref(a.type),
        createdAt: at,
        read: new Date(at).getTime() <= seen || readSet.has(a.id),
      };
    });
}

/** Same shape as the staff bell's API, so one bell component serves both. */
export async function partnerInbox(agentId, { limit = 40 } = {}) {
  const [activity, row] = await Promise.all([agentActivityLog(agentId, { limit: 80 }), inboxRow(agentId)]);
  const items = inboxItems(activity, row ?? {});
  return { notifications: items.slice(0, limit), unread: items.filter((i) => !i.read).length };
}

/** Mark one item read, or everything up to now when `id` is empty. */
export async function markPartnerRead(agentId, id = null, now = new Date()) {
  const row = await inboxRow(agentId);
  if (!id) {
    await upsertBy(PARTNER_INBOX, "agentId", agentId, { seenAt: now.toISOString(), readIds: [] });
    return;
  }
  const readIds = [...new Set([...(row?.readIds ?? []), String(id)])].slice(-200);
  await upsertBy(PARTNER_INBOX, "agentId", agentId, { seenAt: row?.seenAt ?? null, readIds });
}
