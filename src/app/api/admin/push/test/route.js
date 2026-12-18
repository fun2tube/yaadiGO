import { authorise } from "@/lib/cms/auth";
import { pushToUser } from "@/lib/crm/push";

export const dynamic = "force-dynamic";

/** Send the signed-in person a test alert on every phone they set up. */
export async function POST() {
  const { user, denied } = await authorise();
  if (denied) return denied;
  const sent = await pushToUser(user.id, {
    title: "Test alert from YaadiGo",
    body: "Phone alerts work. New leads, bookings and payments will show like this.",
    href: "/admin",
  });
  return Response.json({ ok: true, sent });
}
