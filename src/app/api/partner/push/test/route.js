import { currentAgent } from "@/lib/partners/session";
import { agentPushId, pushToUser } from "@/lib/crm/push";

export const dynamic = "force-dynamic";

/** Send the signed-in partner a test alert on every phone they set up. */
export async function POST() {
  const agent = await currentAgent();
  if (!agent) return Response.json({ message: "Not signed in." }, { status: 401 });
  const sent = await pushToUser(agentPushId(agent.id), {
    title: "Test alert from YaadiGo",
    body: "Phone alerts work. New leads, bookings and payouts will show like this.",
    href: "/partner",
  });
  return Response.json({ ok: true, sent });
}
