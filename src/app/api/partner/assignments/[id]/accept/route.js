import { acceptAgreement } from "@/lib/partners/agents";
import { clientIp, readJson, respond } from "@/lib/partners/http";
import { authorisePartner } from "@/lib/partners/session";

export const dynamic = "force-dynamic";

export async function POST(request, { params }) {
  const { id } = await params;
  return respond(async () => {
    const { agent, denied } = await authorisePartner({ approved: true });
    if (denied) return denied;
    const body = await readJson(request);
    const assignment = await acceptAgreement(id, agent.id, { name: body.name, ip: clientIp(request) });
    return { assignment };
  });
}
