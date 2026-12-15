import { withdrawChange } from "@/lib/partners/offers";
import { respond } from "@/lib/partners/http";
import { authorisePartner } from "@/lib/partners/session";

export const dynamic = "force-dynamic";

/** Take back a change still waiting for review. */
export async function DELETE(_request, { params }) {
  const { id } = await params;
  return respond(async () => {
    const { agent, denied } = await authorisePartner({ approved: true });
    if (denied) return denied;
    return { change: await withdrawChange(agent.id, id) };
  });
}
