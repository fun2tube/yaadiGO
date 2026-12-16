import { authorise } from "@/lib/cms/auth";
import { retryOutboxMessage } from "@/lib/crm/outbox-worker";

export const dynamic = "force-dynamic";

/**
 * One more go at a message that didn't go out. The worker's next run sends it.
 */
export async function POST(_request, { params }) {
  const { user, denied } = await authorise("bookings.write");
  if (denied) return denied;
  const { id } = await params;
  const result = await retryOutboxMessage(String(id ?? "").slice(0, 80));
  if (result.error) return Response.json({ message: result.error }, { status: 400 });
  console.info(`[outbox] retry of ${id} asked for by ${user.name ?? user.id}`);
  return Response.json({ ok: true });
}
