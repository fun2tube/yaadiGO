import { readJson, respond } from "@/lib/partners/http";
import { authorisePartner } from "@/lib/partners/session";
import { removeWebhook, saveWebhook } from "@/lib/partners/techyaadi";

export const dynamic = "force-dynamic";

/** Set the address YaadiGo posts events to; `rotate` makes a new secret. */
export async function PUT(request) {
  return respond(async () => {
    const { agent, denied } = await authorisePartner({ approved: true });
    if (denied) return denied;
    const body = await readJson(request);
    return saveWebhook(agent.id, { url: body?.url, rotate: Boolean(body?.rotate) });
  });
}

export async function DELETE() {
  return respond(async () => {
    const { agent, denied } = await authorisePartner({ approved: true });
    if (denied) return denied;
    return removeWebhook(agent.id);
  });
}
