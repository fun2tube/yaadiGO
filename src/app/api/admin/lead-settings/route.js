import { audit } from "@/lib/cms/audit";
import { authorise } from "@/lib/cms/auth";
import { saveLeadSettings } from "@/lib/marketplace/lead-settings";

export const dynamic = "force-dynamic";

/** Save the lead packs' prices and the lead market's rules. */
export async function PUT(request) {
  const { user, denied } = await authorise("partners.write");
  if (denied) return denied;
  const body = await request.json().catch(() => null);
  if (!body || typeof body !== "object") return Response.json({ message: "Nothing to save." }, { status: 400 });
  const settings = await saveLeadSettings(body, { by: user.name ?? user.email });
  await audit({ action: "lead.settings", actor: user, target: { type: "settings", id: "lead-market" }, detail: settings, request });
  return Response.json({ settings });
}
