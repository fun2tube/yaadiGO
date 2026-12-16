import { revalidatePath } from "next/cache";
import { audit } from "@/lib/cms/audit";
import { authorise } from "@/lib/cms/auth";
import { moderateReview } from "@/lib/reviews";

export const dynamic = "force-dynamic";

/** Approve or hide a traveller's review. */
export async function PUT(request) {
  const { user, denied } = await authorise("content.write");
  if (denied) return denied;
  const body = await request.json().catch(() => null);
  const result = await moderateReview(String(body?.id ?? ""), String(body?.status ?? ""));
  if (result.error) return Response.json({ message: result.error }, { status: 400 });
  await audit({ action: "review.moderate", actor: user, target: { type: "review", id: result.review.id }, detail: { status: result.review.status }, request });
  if (result.review.tripSlug) revalidatePath(`/group-tours/${result.review.tripSlug}`);
  return Response.json({ review: result.review });
}
