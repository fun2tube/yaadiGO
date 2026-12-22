import { authorise } from "@/lib/cms/auth";
import "@/lib/crm";
import { CallUpdateSchema } from "@/lib/assistant/shared";
import { applyCallUpdate } from "@/lib/assistant/apply";

export const dynamic = "force-dynamic";

/** The person pressed Save on the assistant's card. */
export async function POST(request) {
  const { user, denied } = await authorise("leads.write");
  if (denied) return denied;
  const parsed = CallUpdateSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return Response.json({ message: "That entry didn't look right. Ask the assistant again." }, { status: 400 });
  const result = await applyCallUpdate(parsed.data, { actor: user });
  if (result.error) return Response.json({ message: result.error }, { status: result.status });
  return Response.json({ ok: true, leadId: result.lead.id, followUpAt: result.lead.followUpAt ?? null });
}
