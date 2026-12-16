import { proposeDeparture } from "@/lib/partners/offers";
import { readJson, respond } from "@/lib/partners/http";
import { authorisePartner } from "@/lib/partners/session";

export const dynamic = "force-dynamic";

/** A new departure on the trip, sent to YaadiGo for review. */
export async function POST(request, { params }) {
  const { id } = await params;
  return respond(async () => {
    const { agent, denied } = await authorisePartner({ approved: true });
    if (denied) return denied;
    return { change: await proposeDeparture(agent.id, id, await readJson(request)) };
  });
}
