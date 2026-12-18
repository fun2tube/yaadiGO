import { authorise } from "@/lib/cms/auth";
import { publicVapidKey, removeSubscription, saveSubscription, subscriptionsFor } from "@/lib/crm/push";

export const dynamic = "force-dynamic";

/**
 * Phone alerts for the signed-in admin user. Scoped by the session: a phone
 * is only ever added to, or taken from, the person who is signed in on it.
 *
 *   GET     the public key the browser subscribes with, and how many phones
 *           this user has alerts on
 *   POST    { subscription }  turn alerts on for this phone
 *   DELETE  { endpoint }      turn them off for this phone
 */
export async function GET(request) {
  const { user, denied } = await authorise();
  if (denied) return denied;
  const publicKey = await publicVapidKey();
  if (!publicKey) {
    return Response.json({ message: "Phone alerts aren't available on this server yet." }, { status: 503 });
  }
  const subs = await subscriptionsFor(user.id);
  const endpoint = new URL(request.url).searchParams.get("endpoint");
  return Response.json({ publicKey, phones: subs.length, thisPhone: Boolean(endpoint && subs.some((s) => s.endpoint === endpoint)) });
}

export async function POST(request) {
  const { user, denied } = await authorise();
  if (denied) return denied;
  const input = await request.json().catch(() => ({}));
  const saved = await saveSubscription(user.id, input?.subscription, {
    device: request.headers.get("user-agent") ?? "",
  });
  if (!saved) return Response.json({ message: "That phone couldn't be set up for alerts." }, { status: 400 });
  return Response.json({ ok: true });
}

export async function DELETE(request) {
  const { user, denied } = await authorise();
  if (denied) return denied;
  const input = await request.json().catch(() => ({}));
  await removeSubscription(user.id, String(input?.endpoint ?? ""));
  return Response.json({ ok: true });
}
