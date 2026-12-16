import { z } from "zod";
import { claimCredit, setProgress } from "@/lib/marketplace/lead-sales";
import { PartnerError } from "@/lib/partners/agents";
import { readJson, respond } from "@/lib/partners/http";
import { authorisePartner } from "@/lib/partners/session";

export const dynamic = "force-dynamic";

const Body = z.union([
  z.object({ progress: z.string().max(20) }),
  z.object({ creditReason: z.string().max(30) }),
]);

/** Say where a bought lead has got to, or report it as bad for credit back. */
export async function PATCH(request, { params }) {
  const { id } = await params;
  return respond(async () => {
    const { agent, denied } = await authorisePartner({ approved: true });
    if (denied) return denied;
    const parsed = Body.safeParse(await readJson(request));
    if (!parsed.success) throw new PartnerError("That didn't look right.");
    if ("creditReason" in parsed.data) return { purchase: await claimCredit(agent.id, id, parsed.data.creditReason) };
    return { purchase: await setProgress(agent.id, id, parsed.data.progress) };
  });
}
