import { z } from "zod";
import { authorise } from "@/lib/cms/auth";
import { endAssignment, PartnerError } from "@/lib/partners/agents";
import { readJson, respond } from "@/lib/partners/http";

export const dynamic = "force-dynamic";

const Body = z.object({ action: z.literal("end"), reason: z.string().max(500) });

export async function POST(request, { params }) {
  const { id } = await params;
  return respond(async () => {
    const { user, denied } = await authorise("partners.write");
    if (denied) return denied;
    const parsed = Body.safeParse(await readJson(request));
    if (!parsed.success) throw new PartnerError("Say why the assignment ends.");
    return { assignment: await endAssignment(id, { by: user.name ?? user.email, reason: parsed.data.reason }) };
  });
}
