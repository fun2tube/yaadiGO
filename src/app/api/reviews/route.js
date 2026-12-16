import { enforceRateLimit } from "@/lib/ai";
import { getTicket } from "@/lib/marketplace/checkout";
import { submitReview } from "@/lib/reviews";

export const dynamic = "force-dynamic";

/** A traveller reviews their trip from their own ticket link. */
export async function POST(request) {
  try {
    enforceRateLimit(request, "review", 10);
  } catch {
    return Response.json({ message: "Too many tries. Wait a few minutes." }, { status: 429 });
  }
  const body = await request.json().catch(() => null);
  const ticket = body?.token ? await getTicket(String(body.token)) : null;
  if (!ticket) return Response.json({ message: "That ticket link isn't valid." }, { status: 404 });
  const result = await submitReview({ ticket, input: body });
  if (result.error) return Response.json({ message: result.error }, { status: 422 });
  return Response.json({ ok: true });
}
