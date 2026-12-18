import { razorpayHealth, signForSelfTest } from "@/lib/crm/razorpay";

export const dynamic = "force-dynamic";

/**
 * Payments health, for the deploy log (which is public): no key, secret or
 * customer detail in the answer, only where things come from and whether
 * they work. Gated by CRON_SECRET like the other jobs.
 *
 * The webhook self-test posts an event type the webhook ignores, signed with
 * the saved secret, to the public URL — so it proves the route, the proxy and
 * the secret agree without writing anything. A second post with a wrong
 * signature must be turned away.
 */
export async function GET(request) {
  const secret = process.env.CRON_SECRET;
  if (!secret) return Response.json({ message: "CRON_SECRET is not set." }, { status: 503 });
  const provided = (request.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "");
  if (provided !== secret) return Response.json({ message: "Not authorised." }, { status: 401 });

  const health = await razorpayHealth();
  const site = (process.env.NEXT_PUBLIC_SITE_URL || "https://yaadigo.com").replace(/\/$/, "");
  const url = `${site}/api/webhooks/razorpay`;
  const body = JSON.stringify({ event: "yaadigo.self_test", created_at: Math.floor(Date.now() / 1000) });

  async function post(signature) {
    try {
      const response = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-razorpay-signature": signature },
        body,
        signal: AbortSignal.timeout(15000),
      });
      return { status: response.status, answer: (await response.text()).slice(0, 80) };
    } catch (error) {
      return { status: null, answer: String(error?.message ?? error).slice(0, 80) };
    }
  }

  const signature = await signForSelfTest(body);
  const webhook = signature
    ? { signed: await post(signature), wrongSignature: await post("0".repeat(64)) }
    : { skipped: "no webhook secret" };

  return Response.json({ ...health, webhook });
}
