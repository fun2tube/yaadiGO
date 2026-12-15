import { z } from "zod";
import { PartnerError } from "@/lib/partners/agents";
import { setOfflineSeats, updateDeparture } from "@/lib/partners/offers";
import { readJson, respond } from "@/lib/partners/http";
import { authorisePartner } from "@/lib/partners/session";

export const dynamic = "force-dynamic";

/** Change a live departure: seats apply at once, prices and policy go to review. */
export async function PATCH(request, { params }) {
  const { id, departureId } = await params;
  return respond(async () => {
    const { agent, denied } = await authorisePartner({ approved: true });
    if (denied) return denied;
    return updateDeparture(agent.id, id, departureId, await readJson(request));
  });
}

const Offline = z.object({ blocked: z.number().int().min(0).max(200) });

/** Places sold outside YaadiGo. */
export async function POST(request, { params }) {
  const { id, departureId } = await params;
  return respond(async () => {
    const { agent, denied } = await authorisePartner({ approved: true });
    if (denied) return denied;
    const parsed = Offline.safeParse(await readJson(request));
    if (!parsed.success) throw new PartnerError("Enter how many places you sold offline.");
    return setOfflineSeats(agent.id, id, departureId, parsed.data.blocked);
  });
}
