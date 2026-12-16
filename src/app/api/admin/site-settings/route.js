import { revalidatePath } from "next/cache";
import { audit } from "@/lib/cms/audit";
import { authorise } from "@/lib/cms/auth";
import { saveSiteSettings, SettingsError } from "@/lib/cms/site-settings";

export const dynamic = "force-dynamic";

/** Save site settings: business details, socials, SEO IDs, reels, ticker, logos. */
export async function PUT(request) {
  const { user, denied } = await authorise("content.write");
  if (denied) return denied;
  const body = await request.json().catch(() => null);
  if (!body || typeof body !== "object") return Response.json({ message: "Nothing to save." }, { status: 400 });
  // Ad-platform keys open the ad accounts, so only an admin may set or clear them.
  const touchesSecrets =
    Object.values(body.secrets ?? {}).some((v) => typeof v === "string" && v.trim()) || (body.clearSecrets ?? []).length > 0;
  if (touchesSecrets && user.role !== "admin") {
    return Response.json({ message: "Only an admin can change the tracking keys." }, { status: 403 });
  }
  try {
    const settings = await saveSiteSettings(body, { by: user.name ?? user.email });
    await audit({
      action: "site-settings.save",
      actor: user,
      target: { type: "settings", id: "site" },
      // Which keys changed, never their values.
      detail: { sections: Object.keys(settings), keysChanged: touchesSecrets ? Object.keys({ ...body.secrets, ...Object.fromEntries((body.clearSecrets ?? []).map((k) => [k, 1])) }) : [] },
      request,
    });
    revalidatePath("/", "layout");
    return Response.json({ settings });
  } catch (error) {
    if (error instanceof SettingsError) return Response.json({ message: error.message }, { status: 400 });
    throw error;
  }
}
