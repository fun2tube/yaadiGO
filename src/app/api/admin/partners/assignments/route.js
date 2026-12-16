import { z } from "zod";
import { authorise } from "@/lib/cms/auth";
import { assignAgent, moveTrip, PartnerError } from "@/lib/partners/agents";
import { readJson, respond } from "@/lib/partners/http";

export const dynamic = "force-dynamic";

const Body = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("assign"),
    tripSlug: z.string(),
    agentId: z.string(),
    role: z.enum(["main", "backup"]),
    commissionBps: z.number().int().nullable().optional(),
    commissionFixed: z.number().int().nullable().optional(),
    note: z.string().max(500).nullable().optional(),
  }),
  z.object({
    action: z.literal("move"),
    tripSlug: z.string(),
    role: z.enum(["main", "backup"]),
    toAgentId: z.string(),
    reason: z.string().max(500),
    commissionBps: z.number().int().nullable().optional(),
    commissionFixed: z.number().int().nullable().optional(),
  }),
]);

export async function POST(request) {
  return respond(async () => {
    const { user, denied } = await authorise("partners.write");
    if (denied) return denied;
    const parsed = Body.safeParse(await readJson(request));
    if (!parsed.success) throw new PartnerError(parsed.error.issues[0]?.message ?? "Check the form.");
    const { action, ...input } = parsed.data;
    const by = user.name ?? user.email;
    const assignment = action === "assign" ? await assignAgent(input, { by }) : await moveTrip(input, { by });
    return { assignment };
  });
}
