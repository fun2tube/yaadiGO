import { authorise } from "@/lib/cms/auth";
import { saveStaffRules } from "@/lib/crm/attendance";
import { audit } from "@/lib/cms/audit";

export const dynamic = "force-dynamic";

/** Working hours, the office pin and the incentive rule. Admins only. */
export async function POST(request) {
  const { user, denied } = await authorise("team.write");
  if (denied) return denied;
  const body = await request.json().catch(() => null);
  if (!body || typeof body !== "object") return Response.json({ message: "Nothing to save." }, { status: 400 });
  const rules = await saveStaffRules(body);
  await audit({ action: "team.changed", actor: user, target: { type: "staffRules", id: "rules" }, detail: { change: "Staff rules" }, request });
  return Response.json({ ok: true, rules });
}
