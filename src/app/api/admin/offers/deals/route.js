import { revalidatePath } from "next/cache";
import { audit } from "@/lib/cms/audit";
import { authorise } from "@/lib/cms/auth";
import { OfferError, saveDeals } from "@/lib/offers";

export const dynamic = "force-dynamic";

/** Save the automatic deals: group, early bird, invite a friend. */
export async function PUT(request) {
  const { user, denied } = await authorise("content.write");
  if (denied) return denied;
  const body = await request.json().catch(() => null);
  try {
    const deals = await saveDeals(body?.deals ?? {});
    await audit({ action: "deals.save", actor: user, target: { type: "deals", id: "site" }, detail: deals, request });
    revalidatePath("/", "layout");
    return Response.json({ deals });
  } catch (error) {
    if (error instanceof OfferError) return Response.json({ message: error.message }, { status: 400 });
    throw error;
  }
}
