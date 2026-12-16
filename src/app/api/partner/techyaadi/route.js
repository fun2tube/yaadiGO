import { readJson, respond } from "@/lib/partners/http";
import { authorisePartner } from "@/lib/partners/session";
import { setTechyaadiInterest } from "@/lib/partners/techyaadi";

export const dynamic = "force-dynamic";

/** The agent says they want (or no longer want) a TechYaadi website and CRM. */
export async function PATCH(request) {
  return respond(async () => {
    const { agent, denied } = await authorisePartner();
    if (denied) return denied;
    const body = await readJson(request);
    return setTechyaadiInterest(agent.id, Boolean(body?.interested));
  });
}
