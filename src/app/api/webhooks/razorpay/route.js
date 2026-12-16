import "@/lib/crm";
import { verifyWebhook } from "@/lib/crm/razorpay";
import { handleRazorpayEvent } from "@/lib/crm/razorpay-webhook";

/**
 * Razorpay webhook.
 *
 * This is the whole point of the gateway: the customer pays on their phone and
 * the booking updates with nobody typing. A payment recorded by hand from a
 * screenshot is a payment recorded late, wrongly, or not at all.
 *
 * Three rules this route is built around:
 *
 *   1. VERIFY FIRST, PARSE SECOND. The signature is HMAC over the RAW body, so
 *      the body is read as text and only parsed after it checks out. An
 *      unauthenticated endpoint that writes to the payment ledger is the worst
 *      possible thing to get wrong.
 *
 *   2. ALWAYS 200 ONCE VERIFIED. Razorpay retries non-2xx for days. A payment
 *      we have already recorded, or an event we do not handle, is not a failure
 *      — returning 500 for it produces a retry storm and duplicate ledger rows.
 *      A genuine internal error is the one case worth a 500, so the retry is
 *      useful.
 *
 *   3. IDEMPOTENT BY GATEWAY ID (lib/crm/razorpay-webhook.js). Razorpay delivers the same event more than
 *      once, by design. The gateway's payment id is stored as the reference and
 *      checked before writing.
 */

export const dynamic = "force-dynamic";

export async function POST(request) {
  // Raw text, not request.json(). Re-serialising changes key order and
  // whitespace, the HMAC stops matching, and every webhook gets rejected —
  // the most common way a correct integration appears broken.
  const raw = await request.text();
  const signature = request.headers.get("x-razorpay-signature");

  const check = await verifyWebhook(raw, signature);
  if (!check.ok) {
    console.error(`[razorpay] webhook rejected — ${check.reason}`);
    // 400, not 500: a bad signature is not something a retry will fix, and
    // this is the one path where we want Razorpay to stop.
    return Response.json({ message: "Invalid signature." }, { status: 400 });
  }

  let event;
  try {
    event = JSON.parse(raw);
  } catch {
    return Response.json({ message: "Malformed body." }, { status: 400 });
  }

  try {
    const { status, body } = await handleRazorpayEvent(event);
    return Response.json(body, { status });
  } catch (error) {
    // The one case worth a 500. Something is broken on our side and the retry
    // is genuinely useful.
    console.error("[razorpay] webhook handler threw", error);
    return Response.json({ message: "Internal error." }, { status: 500 });
  }
}
