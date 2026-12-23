import { getLead } from "@/lib/crm/leads";
import { canSeeLead } from "@/lib/crm/scope";
import { z } from "zod";
import { authorise } from "@/lib/cms/auth";
import { markCheckSent, recordCheck } from "@/lib/crm/lead-verify";

export const dynamic = "force-dynamic";

const Body = z.union([
  z.object({ sent: z.literal(true) }),
  z.object({ method: z.string().max(20), outcome: z.string().max(30), note: z.string().max(500).optional() }),
]);

/** Record a WhatsApp check sent, or what came of a WhatsApp check or call. */
export async function POST(request, { params }) {
  const { user, denied } = await authorise("leads.write");
  if (denied) return denied;
  const { id } = await params;
  if (!canSeeLead(user, await getLead(id))) return Response.json({ message: "No such lead." }, { status: 404 });
  const parsed = Body.safeParse(await request.json().catch(() => ({})));
  if (!parsed.success) return Response.json({ message: "Pick what came of it." }, { status: 400 });
  const result = "sent" in parsed.data ? await markCheckSent(id, { actor: user }) : await recordCheck(id, parsed.data, { actor: user });
  if (result.error) return Response.json({ message: result.error }, { status: 400 });
  return Response.json({ ok: true, verification: result.lead?.verification ?? null });
}
