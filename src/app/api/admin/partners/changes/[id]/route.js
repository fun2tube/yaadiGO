import { z } from "zod";
import { authorise } from "@/lib/cms/auth";
import { PartnerError } from "@/lib/partners/agents";
import { approveChange, returnChange } from "@/lib/partners/offers";
import { readJson, respond } from "@/lib/partners/http";

export const dynamic = "force-dynamic";

const Body = z.discriminatedUnion("action", [
  z.object({ action: z.literal("approve") }),
  z.object({ action: z.literal("return"), note: z.string().max(500) }),
]);

/** Approve a partner's departure or change, or send it back with a note. */
export async function POST(request, { params }) {
  const { id } = await params;
  return respond(async () => {
    const { user, denied } = await authorise("partners.write");
    if (denied) return denied;
    const parsed = Body.safeParse(await readJson(request));
    if (!parsed.success) throw new PartnerError("Approve it or send it back with a note.");
    const by = user.name ?? user.email;
    const change =
      parsed.data.action === "approve"
        ? await approveChange(id, { by })
        : await returnChange(id, { by, note: parsed.data.note });
    return { change };
  });
}
