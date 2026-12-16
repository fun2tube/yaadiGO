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
  try {
    const settings = await saveSiteSettings(body, { by: user.name ?? user.email });
    await audit({ action: "site-settings.save", actor: user, target: { type: "settings", id: "site" }, detail: { sections: Object.keys(settings) }, request });
    revalidatePath("/", "layout");
    return Response.json({ settings });
  } catch (error) {
    if (error instanceof SettingsError) return Response.json({ message: error.message }, { status: 400 });
    throw error;
  }
}
