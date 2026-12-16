import { revalidatePath } from "next/cache";
import { audit } from "@/lib/cms/audit";
import { authorise } from "@/lib/cms/auth";
import { OfferError, savePromos } from "@/lib/offers";

export const dynamic = "force-dynamic";

/** Save the homepage promo banners, all together. */
export async function PUT(request) {
  const { user, denied } = await authorise("content.write");
  if (denied) return denied;
  const body = await request.json().catch(() => null);
  try {
    const promos = await savePromos(body?.promos ?? []);
    await audit({ action: "promos.save", actor: user, target: { type: "promos", id: "home" }, detail: { count: promos.length }, request });
    revalidatePath("/", "layout");
    return Response.json({ promos });
  } catch (error) {
    if (error instanceof OfferError) return Response.json({ message: error.message }, { status: 400 });
    throw error;
  }
}
