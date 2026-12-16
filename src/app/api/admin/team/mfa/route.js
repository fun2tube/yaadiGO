import { audit } from "@/lib/cms/audit";
import { z } from "zod";
import { authorise } from "@/lib/cms/auth";
import { clearMfa } from "@/lib/cms/mfa";
import { getUser } from "@/lib/cms/users";
import { emit } from "@/lib/crm/events";

export const dynamic = "force-dynamic";

// For a colleague who lost their phone and their recovery codes: an admin
// turns their two-step sign-in off, and they set it up again next sign-in.
export async function DELETE(request) {
  const { user, denied } = await authorise("team.write");
  if (denied) return denied;
  const parsed = z.object({ userId: z.string().min(1) }).safeParse(await request.json().catch(() => ({})));
  if (!parsed.success) return Response.json({ message: "Bad request." }, { status: 400 });
  if (parsed.data.userId === user.id) {
    return Response.json({ message: "Use your own security page for your account." }, { status: 400 });
  }
  const target = await getUser(parsed.data.userId);
  if (!target) return Response.json({ message: "No such account." }, { status: 404 });
  await clearMfa(target.id);
  await audit({ action: "mfa.reset", actor: user, target: { type: "user", id: target.id }, detail: { name: target.name ?? target.email }, request });
  await emit("team.mfa_reset", { userId: target.id, name: target.name ?? target.email }, { actorId: user.id, actorName: user.name ?? user.email });
  return Response.json({ ok: true });
}
