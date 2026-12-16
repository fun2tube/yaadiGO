import { audit } from "@/lib/cms/audit";
import { z } from "zod";
import { authorise } from "@/lib/cms/auth";
import { addCredits } from "@/lib/marketplace/lead-sales";
import { PartnerError } from "@/lib/partners/agents";
import { readJson, respond } from "@/lib/partners/http";

export const dynamic = "force-dynamic";

const Body = z.object({
  pack: z.union([z.number(), z.string()]).optional(),
  credits: z.union([z.number(), z.string()]).optional(),
  paid: z.union([z.number(), z.string()]).optional(),
  bonus: z.union([z.number(), z.string()]).optional(),
  reference: z.string().max(80),
});

/** Record a lead pack (or credits) an agent paid for outside the app (bank or UPI). */
export async function POST(request, { params }) {
  return respond(async () => {
    const { user, denied } = await authorise("partners.write");
    if (denied) return denied;
    const { id } = await params;
    const parsed = Body.safeParse(await readJson(request));
    if (!parsed.success) throw new PartnerError("Enter the rupees paid and the payment reference.");
    const result = await addCredits(id, parsed.data, { by: user.name ?? user.email });
    await audit({ action: "partner.credits", actor: user, target: { type: "agent", id }, detail: parsed.data, request });
    return result;
  });
}
