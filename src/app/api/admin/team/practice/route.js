import { authorise } from "@/lib/cms/auth";
import { audit } from "@/lib/cms/audit";
import { removePractice, setUpPractice } from "@/lib/cms/practice";

export const dynamic = "force-dynamic";

/** Create or reset the practice salesperson. The password is in this reply and nowhere else. */
export async function POST(request) {
  const { user: actor, denied } = await authorise("team.write");
  if (denied) return denied;
  const { user, email, password } = await setUpPractice({ actor });
  await audit({ action: "team.practice_on", actor, target: { type: "user", id: user.id }, request });
  return Response.json({ email, password }, { headers: { "Cache-Control": "no-store" } });
}

export async function DELETE(request) {
  const { user: actor, denied } = await authorise("team.write");
  if (denied) return denied;
  const result = await removePractice();
  if (result.error) return Response.json({ message: result.error }, { status: 404 });
  await audit({ action: "team.practice_off", actor, target: { type: "user", id: result.user.id }, request });
  return Response.json({ ok: true, kept: result.kept });
}
