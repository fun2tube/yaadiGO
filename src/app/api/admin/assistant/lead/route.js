import { authorise } from "@/lib/cms/auth";
import "@/lib/crm";
import { NewLeadSchema } from "@/lib/assistant/shared";
import { saveNewLead } from "@/lib/assistant/new-lead";
import { canSeeLead } from "@/lib/assistant/tools";

export const dynamic = "force-dynamic";

/** The person pressed Add lead on the assistant's card. */
export async function POST(request) {
  const started = Date.now();
  const { user, denied } = await authorise("leads.write");
  if (denied) return denied;
  const parsed = NewLeadSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return Response.json({ message: parsed.error.issues[0]?.message ?? "Check the details." }, { status: 400 });
  const lead = await saveNewLead(parsed.data, { actor: user });
  if (!canSeeLead(user, lead)) {
    return Response.json({ message: "This number is already a lead with a colleague. Your note was added there; ask your manager if it should move to you." }, { status: 409 });
  }
  const already = new Date(lead.createdAt ?? started).getTime() < started - 1000;
  return Response.json({ ok: true, leadId: lead.id, name: lead.name, already, href: `/admin/leads/${lead.id}` });
}
