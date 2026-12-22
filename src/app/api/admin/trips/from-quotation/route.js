import { authorise } from "@/lib/cms/auth";
import { tripFromQuotation } from "@/lib/cms/trip-from-quotation";

export const dynamic = "force-dynamic";

/** Copy a quotation's plan into a draft trip. Who may do it is decided per quotation. */
export async function POST(request) {
  const { user, denied } = await authorise("quotations.read");
  if (denied) return denied;
  const { quotationId } = (await request.json().catch(() => null)) ?? {};
  if (typeof quotationId !== "string" || !quotationId) return Response.json({ message: "Which quotation?" }, { status: 400 });
  const result = await tripFromQuotation(quotationId, user);
  if (result.error) return Response.json({ message: result.error }, { status: result.status ?? 400 });
  return Response.json({ ok: true, already: Boolean(result.already), href: `/admin/trips/${result.trip.slug}` });
}
