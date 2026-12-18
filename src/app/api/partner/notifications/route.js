import { currentAgent } from "@/lib/partners/session";
import { markPartnerRead, partnerInbox } from "@/lib/partners/inbox";

export const dynamic = "force-dynamic";

/**
 * The signed-in partner's bell, in the same shape as /api/admin/notifications.
 *   GET    { notifications, unread }
 *   PATCH  { id } marks one read, { all: true } marks everything read
 */
export async function GET() {
  const agent = await currentAgent();
  if (!agent) return Response.json({ message: "Not signed in." }, { status: 401 });
  return Response.json(await partnerInbox(agent.id));
}

export async function PATCH(request) {
  const agent = await currentAgent();
  if (!agent) return Response.json({ message: "Not signed in." }, { status: 401 });
  const input = await request.json().catch(() => ({}));
  await markPartnerRead(agent.id, input?.all ? null : String(input?.id ?? "") || null);
  return Response.json({ ok: true });
}
