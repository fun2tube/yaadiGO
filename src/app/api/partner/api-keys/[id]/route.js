import { respond } from "@/lib/partners/http";
import { authorisePartner } from "@/lib/partners/session";
import { revokeApiKey } from "@/lib/partners/techyaadi";

export const dynamic = "force-dynamic";

export async function DELETE(_request, { params }) {
  const { id } = await params;
  return respond(async () => {
    const { agent, denied } = await authorisePartner({ approved: true });
    if (denied) return denied;
    return revokeApiKey(agent.id, id);
  });
}
