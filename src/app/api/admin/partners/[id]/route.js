import { audit } from "@/lib/cms/audit";
import { z } from "zod";
import { authorise } from "@/lib/cms/auth";
import { approveAgent, PartnerError, removeAgent, setAgentCommission, suspendAgent } from "@/lib/partners/agents";
import { readJson, respond } from "@/lib/partners/http";

export const dynamic = "force-dynamic";

const Body = z.discriminatedUnion("action", [
  z.object({ action: z.literal("approve"), commissionBps: z.number().int().optional() }),
  z.object({ action: z.literal("suspend"), reason: z.string().max(500) }),
  z.object({ action: z.literal("remove"), reason: z.string().max(500).optional() }),
  z.object({ action: z.literal("commission"), commissionBps: z.number().int() }),
]);

export async function POST(request, { params }) {
  const { id } = await params;
  return respond(async () => {
    const { user, denied } = await authorise("partners.write");
    if (denied) return denied;
    const parsed = Body.safeParse(await readJson(request));
    if (!parsed.success) throw new PartnerError("That isn't something a partner can be changed by.");
    const body = parsed.data;
    const by = user.name ?? user.email;
    await audit({
      action: "partner.changed",
      actor: user,
      target: { type: "agent", id },
      detail: { change: body.action ?? "commission", commissionBps: body.commissionBps ?? null, reason: body.reason ?? null },
      request,
    });

    if (body.action === "approve") return { agent: await approveAgent(id, { by, commissionBps: body.commissionBps }) };
    if (body.action === "suspend") return { agent: await suspendAgent(id, { by, reason: body.reason }) };
    if (body.action === "remove") return { agent: await removeAgent(id, { by, reason: body.reason }) };
    return { agent: await setAgentCommission(id, { by, commissionBps: body.commissionBps }) };
  });
}
