import { currentAgent } from "@/lib/partners/session";
import { agentPushId, publicVapidKey, removeSubscription, saveSubscription, subscriptionsFor } from "@/lib/crm/push";

export const dynamic = "force-dynamic";

/**
 * Phone alerts for the signed-in partner, the same as the admin route but
 * scoped to the partner session. A phone is only ever added to, or taken
 * from, the agent who is signed in on it.
 */
async function signedIn() {
  const agent = await currentAgent();
  return agent ? agentPushId(agent.id) : null;
}

export async function GET(request) {
  const id = await signedIn();
  if (!id) return Response.json({ message: "Not signed in." }, { status: 401 });
  const publicKey = await publicVapidKey();
  if (!publicKey) {
    return Response.json({ message: "Phone alerts aren't available on this server yet." }, { status: 503 });
  }
  const subs = await subscriptionsFor(id);
  const endpoint = new URL(request.url).searchParams.get("endpoint");
  return Response.json({ publicKey, phones: subs.length, thisPhone: Boolean(endpoint && subs.some((s) => s.endpoint === endpoint)) });
}

export async function POST(request) {
  const id = await signedIn();
  if (!id) return Response.json({ message: "Not signed in." }, { status: 401 });
  const input = await request.json().catch(() => ({}));
  const saved = await saveSubscription(id, input?.subscription, { device: request.headers.get("user-agent") ?? "" });
  if (!saved) return Response.json({ message: "That phone couldn't be set up for alerts." }, { status: 400 });
  return Response.json({ ok: true });
}

export async function DELETE(request) {
  const id = await signedIn();
  if (!id) return Response.json({ message: "Not signed in." }, { status: 401 });
  const input = await request.json().catch(() => ({}));
  await removeSubscription(id, String(input?.endpoint ?? ""));
  return Response.json({ ok: true });
}
