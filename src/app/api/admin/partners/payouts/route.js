import { audit } from "@/lib/cms/audit";
import { z } from "zod";
import { authorise } from "@/lib/cms/auth";
import { PartnerError } from "@/lib/partners/agents";
import { readJson, respond } from "@/lib/partners/http";
import { canRecordPayouts } from "@/lib/crm/schema";
import { recordPayout } from "@/lib/marketplace/ledger";

export const dynamic = "force-dynamic";

const Body = z.object({
  agentId: z.string().min(1),
  tripSlug: z.string().min(1),
  departureId: z.string().min(1),
  tranche: z.enum(["before", "after"]),
  amount: z.number().finite(),
  reference: z.string().max(80),
  paidOn: z.string(),
  note: z.string().max(300).optional(),
});

/**
 * Record a bank transfer to an agent that staff have already made. Nothing
 * here moves money: it is the record the agent's statement is matched against.
 */
export async function POST(request) {
  return respond(async () => {
    const { user, denied } = await authorise();
    if (denied) return denied;
    if (!canRecordPayouts(user)) return Response.json({ message: "Your account does not have access to that." }, { status: 403 });
    const parsed = Body.safeParse(await readJson(request));
    if (!parsed.success) throw new PartnerError("Fill in the amount, the bank reference and the date.");
    const payout = await recordPayout(parsed.data, { by: user.name ?? user.email });
    await audit({ action: "payout.recorded", actor: user, target: { type: "payout", id: payout?.id ?? null }, detail: parsed.data, request });
    return { payout };
  });
}
