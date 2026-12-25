import { z } from "zod";
import "@/lib/crm";
import { startQuotePayment } from "@/lib/crm/quote-pay";

export const dynamic = "force-dynamic";

/**
 * The customer pays on their quotation. The token is the credential, as on
 * the decision beside this route. It answers with Razorpay's page to open.
 */
const Schema = z.object({
  amount: z.number().int("Type an amount in whole rupees.").min(1, "Type an amount to pay.").max(10000000, "That amount is too high."),
  seen: z.number().min(0).max(100000000).optional(),
  email: z.union([z.literal(""), z.email("Check the email address.").max(160)]).optional(),
});

export async function POST(request, { params }) {
  const { token } = await params;
  const parsed = Schema.safeParse(await request.json().catch(() => ({})));
  if (!parsed.success) return Response.json({ message: parsed.error.issues[0]?.message ?? "That didn't look right." }, { status: 400 });
  const result = await startQuotePayment(token, parsed.data);
  if (result.error) return Response.json({ message: result.error, reload: Boolean(result.reload) }, { status: result.status ?? 409 });
  return Response.json(result.paid ? { paid: true } : { url: result.url });
}
