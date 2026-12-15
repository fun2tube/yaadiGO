import { payForTest } from "@/lib/marketplace/checkout";

export const dynamic = "force-dynamic";

/** Local copies only (see testPaymentsOn): pay a checkout without a gateway. */
export async function POST(_request, { params }) {
  const { token } = await params;
  const result = await payForTest(token);
  if (result.error)
    return Response.json({ message: result.error }, { status: 403 });
  return Response.json({ ok: true });
}
