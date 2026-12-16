import { revalidatePath } from "next/cache";
import { audit } from "@/lib/cms/audit";
import { authorise } from "@/lib/cms/auth";
import { OfferError, deleteCoupon, saveCoupon } from "@/lib/offers";

export const dynamic = "force-dynamic";

/** Add or change a coupon code. */
export async function PUT(request) {
  const { user, denied } = await authorise("content.write");
  if (denied) return denied;
  const body = await request.json().catch(() => null);
  if (!body?.coupon) return Response.json({ message: "Nothing to save." }, { status: 400 });
  try {
    const coupon = await saveCoupon(body.coupon, { previousCode: body.previousCode, by: user.name ?? user.email });
    await audit({ action: "coupon.save", actor: user, target: { type: "coupon", id: coupon.code }, detail: { type: coupon.type, amount: coupon.amount, active: coupon.active }, request });
    revalidatePath("/", "layout");
    return Response.json({ coupon });
  } catch (error) {
    if (error instanceof OfferError) return Response.json({ message: error.message }, { status: 400 });
    throw error;
  }
}

/** Delete a code nobody has used. */
export async function DELETE(request) {
  const { user, denied } = await authorise("content.write");
  if (denied) return denied;
  const code = new URL(request.url).searchParams.get("code");
  try {
    await deleteCoupon(code);
    await audit({ action: "coupon.delete", actor: user, target: { type: "coupon", id: String(code) }, request });
    revalidatePath("/", "layout");
    return Response.json({ ok: true });
  } catch (error) {
    if (error instanceof OfferError) return Response.json({ message: error.message }, { status: 400 });
    throw error;
  }
}
