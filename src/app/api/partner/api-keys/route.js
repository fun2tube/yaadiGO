import { readJson, respond } from "@/lib/partners/http";
import { authorisePartner } from "@/lib/partners/session";
import { createApiKey } from "@/lib/partners/techyaadi";

export const dynamic = "force-dynamic";

/** A new key for the agent's own system. The key comes back once. */
export async function POST(request) {
  return respond(async () => {
    const { agent, denied } = await authorisePartner({ approved: true });
    if (denied) return denied;
    const body = await readJson(request);
    return createApiKey(agent.id, body?.label);
  });
}
