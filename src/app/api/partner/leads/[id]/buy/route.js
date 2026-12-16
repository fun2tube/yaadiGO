import { buyLead } from "@/lib/marketplace/lead-sales";
import { respond } from "@/lib/partners/http";
import { authorisePartner } from "@/lib/partners/session";

export const dynamic = "force-dynamic";

/** Buy a lead with credits. The contact unlocks on the Leads page. */
export async function POST(_request, { params }) {
  const { id } = await params;
  return respond(async () => {
    const { agent, denied } = await authorisePartner({ approved: true });
    if (denied) return denied;
    return { purchase: await buyLead(agent.id, id) };
  });
}
