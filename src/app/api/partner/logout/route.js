import { endPartnerSession } from "@/lib/partners/session";

export const dynamic = "force-dynamic";

export async function POST() {
  await endPartnerSession();
  return Response.json({ ok: true });
}
