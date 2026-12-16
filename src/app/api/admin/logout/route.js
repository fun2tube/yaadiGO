import { audit } from "@/lib/cms/audit";
import { cookies } from "next/headers";
import { SESSION_COOKIE, currentUser } from "@/lib/cms/auth";

export const dynamic = "force-dynamic";

export async function POST(request) {
  const user = await currentUser();
  if (user) await audit({ action: "signout", actor: user, request });
  const jar = await cookies();
  jar.delete(SESSION_COOKIE);
  return Response.json({ ok: true });
}
