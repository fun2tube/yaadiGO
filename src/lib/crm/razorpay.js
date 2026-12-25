import "server-only";

import crypto from "node:crypto";

/**
 * Razorpay payment links.
 *
 * Why a payment LINK rather than a checkout widget: the link can be sent on
 * WhatsApp, which is where Indian trip decisions are actually made. A customer
 * who has just said yes on a call pays from their phone in the next thirty
 * seconds, and that is the whole point — the gap between "yes" and money is
 * where bookings are lost to whoever makes paying easier.
 *
 * Written against the documented HTTP API rather than the SDK, consistent with
 * how the notification providers are done here, and to keep the dependency
 * count where it is.
 *
 * MONEY IS IN PAISE at this boundary. Razorpay takes the smallest currency
 * unit; this codebase holds rupees above the repository. Every conversion
 * happens in this file and nowhere else, because a factor-of-100 error in a
 * payment amount is the most expensive bug available.
 */

const API = "https://api.razorpay.com/v1";

/** Keys in the server's environment. Sync, for checks that can't wait on the database. */
export function razorpayEnvConfigured() {
  return Boolean(process.env.RAZORPAY_KEY_ID && process.env.RAZORPAY_KEY_SECRET);
}

/**
 * The keys to use: the server's environment first, else the ones saved
 * (sealed) in Admin → Site settings → Payments. Imported lazily, so this
 * file stays usable where the database isn't.
 */
async function savedSecret(field) {
  try {
    const { readSecret } = await import("@/lib/cms/site-settings");
    return await readSecret(field);
  } catch {
    return null;
  }
}

async function credentials() {
  if (razorpayEnvConfigured()) {
    return { keyId: process.env.RAZORPAY_KEY_ID, keySecret: process.env.RAZORPAY_KEY_SECRET };
  }
  const [keyId, keySecret] = await Promise.all([savedSecret("razorpayKeyId"), savedSecret("razorpayKeySecret")]);
  return keyId && keySecret ? { keyId, keySecret } : null;
}

export async function razorpayConfigured() {
  return Boolean(await credentials());
}

/** The public key id, for the checkout page. Never the secret. */
export async function razorpayKeyId() {
  return (await credentials())?.keyId ?? null;
}

/**
 * Refuse to take real money from a development machine.
 *
 * The credentials in this project are LIVE. A payment link created while
 * testing is a real link that charges a real card, and a refund costs the
 * business the gateway fee plus an awkward phone call. Production is detected,
 * never assumed, and the override is explicit and obvious in a log.
 */
function liveKeyGuard(creds) {
  if (!String(creds?.keyId ?? "").startsWith("rzp_live_")) return null;
  if (process.env.NODE_ENV === "production") return null;
  if (process.env.RAZORPAY_ALLOW_LIVE_IN_DEV === "1") {
    console.warn("[razorpay] LIVE key in use outside production — this takes real money.");
    return null;
  }
  return "Razorpay is configured with a LIVE key and this is not production. Use test keys locally, or set RAZORPAY_ALLOW_LIVE_IN_DEV=1 if you really mean to charge a real card.";
}

function authHeader(creds) {
  const pair = `${creds.keyId}:${creds.keySecret}`;
  return `Basic ${Buffer.from(pair).toString("base64")}`;
}

async function call(creds, path, { method = "POST", body } = {}) {
  const response = await fetch(`${API}${path}`, {
    method,
    headers: { Authorization: authHeader(creds), "Content-Type": "application/json" },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(15000),
  });

  const text = await response.text();
  let json = null;
  try {
    json = JSON.parse(text);
  } catch {
    /* Razorpay returns JSON on every documented path; a non-JSON body is an
       outage or a proxy, and the status below says so. */
  }

  if (!response.ok) {
    const reason = json?.error?.description ?? `Razorpay responded ${response.status}`;
    throw new Error(reason);
  }
  return json;
}

/**
 * A payment link for one booking.
 *
 * `amount` is in RUPEES, like everywhere above the repository. It is converted
 * here, once.
 *
 * Idempotency is the caller's job via `reference`: Razorpay rejects a duplicate
 * `reference_id`, which is deliberate — two links for the same instalment means
 * a customer can pay twice.
 */
export async function createPaymentLink({
  booking,
  amount,
  description,
  kind = "advance",
  expiresInDays = 7,
  // Online checkout: a short window, a page to come back to, and the hold
  // the money is for. Razorpay refuses an expiry under 15 minutes away.
  expiresInMinutes = null,
  callbackUrl = null,
  notes = {},
}) {
  const creds = await credentials();
  if (!creds) {
    return { error: "Razorpay is not set up. Add the keys in Admin → Site settings → Payments." };
  }
  const blocked = liveKeyGuard(creds);
  if (blocked) return { error: blocked };

  const rupees = Math.round(Number(amount) || 0);
  if (rupees <= 0) return { error: "Enter an amount to collect." };

  // Razorpay needs at least one contactable field, and rejects a malformed
  // phone outright. Digits only, with the country code.
  const phone = String(booking.phone ?? "").replace(/\D/g, "");
  const contact = phone.length === 10 ? `+91${phone}` : phone ? `+${phone}` : null;

  try {
    const link = await call(creds, "/payment_links", {
      body: {
        amount: rupees * 100,
        currency: "INR",
        accept_partial: false,
        description: (description ?? `${booking.tripTitle} — ${kind}`).slice(0, 2048),
        reference_id: `${booking.reference}-${kind}-${Date.now()}`,
        customer: {
          name: booking.name ?? undefined,
          email: booking.email ?? undefined,
          contact: contact ?? undefined,
        },
        // We send our own messages through the outbox, so the gateway should
        // not also email and SMS the customer — two different-looking requests
        // for the same money reads as a scam.
        notify: { sms: false, email: false },
        reminder_enable: true,
        expire_by:
          Math.floor(Date.now() / 1000) + (expiresInMinutes ? Math.max(16, expiresInMinutes) * 60 : expiresInDays * 86400),
        ...(callbackUrl ? { callback_url: callbackUrl, callback_method: "get" } : {}),
        // Echoed back on the webhook. This is how a payment finds its booking
        // without trusting anything the customer could edit.
        notes: {
          ...notes,
          bookingId: String(booking.id),
          bookingReference: String(booking.reference),
          kind,
        },
      },
    });

    return {
      link: {
        id: link.id,
        url: link.short_url,
        amount: rupees,
        kind,
        status: link.status,
        expiresAt: link.expire_by ? new Date(link.expire_by * 1000).toISOString() : null,
      },
    };
  } catch (error) {
    console.error("[razorpay] could not create a payment link", error);
    return { error: String(error?.message ?? error).slice(0, 300) };
  }
}

/**
 * A UPI QR code for one booking, for the customer who would rather scan than
 * tap a link (at the office, or a QR image sent on WhatsApp).
 *
 * Single use and fixed amount, so one scan pays one instalment and the
 * payment can be matched: the booking id rides in `notes` exactly as on a
 * payment link, and comes back on the `qr_code.credited` webhook. A static
 * shop QR carries no booking, so it can never be matched automatically.
 */
export async function createPaymentQr({ booking, amount, kind = "advance", expiresInDays = 7 }) {
  const creds = await credentials();
  if (!creds) {
    return { error: "Razorpay is not set up. Add the keys in Admin → Site settings → Payments." };
  }
  const blocked = liveKeyGuard(creds);
  if (blocked) return { error: blocked };

  const rupees = Math.round(Number(amount) || 0);
  if (rupees <= 0) return { error: "Enter an amount to collect." };

  try {
    const qr = await call(creds, "/payments/qr_codes", {
      body: {
        type: "upi_qr",
        name: "YaadiGo",
        usage: "single_use",
        fixed_amount: true,
        payment_amount: rupees * 100,
        description: `${booking.tripTitle ?? "Trip"} — ${kind}`.slice(0, 255),
        close_by: Math.floor(Date.now() / 1000) + expiresInDays * 86400,
        notes: {
          bookingId: String(booking.id),
          bookingReference: String(booking.reference),
          kind,
        },
      },
    });
    return {
      qr: {
        id: qr.id,
        imageUrl: qr.image_url,
        amount: rupees,
        kind,
        status: qr.status,
        expiresAt: qr.close_by ? new Date(qr.close_by * 1000).toISOString() : null,
      },
    };
  } catch (error) {
    console.error("[razorpay] could not create a QR code", error);
    return { error: String(error?.message ?? error).slice(0, 300) };
  }
}

/** A payment link as Razorpay has it now, with the payments made on it. Read only. */
export async function fetchPaymentLink(id) {
  const creds = await credentials();
  if (!creds) throw new Error("Razorpay is not set up.");
  return call(creds, `/payment_links/${encodeURIComponent(id)}`, { method: "GET" });
}

/**
 * Switch off an unpaid payment link, so nobody can pay an old amount.
 *
 * Razorpay refuses when the link is already paid, cancelled or expired. That
 * is not a failure to shrug at: `status` says which, and "paid" means there
 * is money to write down.
 */
export async function cancelPaymentLink(id) {
  const creds = await credentials();
  if (!creds) return { error: "Razorpay is not set up." };
  const blocked = liveKeyGuard(creds);
  if (blocked) return { error: blocked };
  const path = `/payment_links/${encodeURIComponent(id)}`;
  try {
    return { status: (await call(creds, `${path}/cancel`, { body: {} }))?.status ?? "cancelled" };
  } catch (error) {
    const status = (await call(creds, path, { method: "GET" }).catch(() => null))?.status;
    if (["paid", "cancelled", "expired"].includes(status)) return { status };
    return { error: String(error?.message ?? error).slice(0, 300) };
  }
}

/** One payment as Razorpay has it, with `fee`: what they kept, GST included, in paise. Read only. */
export async function fetchPayment(id) {
  const creds = await credentials();
  if (!creds) throw new Error("Razorpay is not set up.");
  return call(creds, `/payments/${encodeURIComponent(id)}`, { method: "GET" });
}

/** The payments made on a QR code. Read only. */
export async function fetchQrPayments(id) {
  const creds = await credentials();
  if (!creds) throw new Error("Razorpay is not set up.");
  return call(creds, `/payments/qr_codes/${encodeURIComponent(id)}/payments`, { method: "GET" });
}

/**
 * Is this webhook genuinely from Razorpay?
 *
 * HMAC-SHA256 of the RAW body with the webhook secret. The raw body matters:
 * parsing and re-serialising changes key order and whitespace, and the
 * signature no longer matches — which is the single most common reason a
 * correct integration rejects every webhook.
 *
 * `timingSafeEqual` because a plain `===` on a signature leaks, byte by byte,
 * how much of a forged signature was right.
 */
/**
 * Give a payment back, in full or in part. `amountPaise` is in PAISE here
 * because it is always a gateway amount read back from a payment. Razorpay
 * refuses a second refund beyond what was paid, so a retry cannot pay out twice.
 */
export async function refundPayment({ paymentId, amountPaise, receipt, notes = {} }) {
  const creds = await credentials();
  if (!creds) return { error: "Razorpay is not set up." };
  const blocked = liveKeyGuard(creds);
  if (blocked) return { error: blocked };
  if (!/^pay_[A-Za-z0-9]+$/.test(String(paymentId ?? ""))) return { error: "Not a Razorpay payment id." };
  const amount = Math.round(Number(amountPaise) || 0);
  if (amount <= 0) return { error: "Nothing to refund." };
  try {
    const refund = await call(creds, `/payments/${paymentId}/refund`, {
      body: { amount, speed: "normal", receipt: receipt ? String(receipt).slice(0, 40) : undefined, notes },
    });
    return { refund };
  } catch (error) {
    return { error: error.message };
  }
}

export async function verifyWebhook(rawBody, signature) {
  const secret = process.env.RAZORPAY_WEBHOOK_SECRET || (await savedSecret("razorpayWebhookSecret"));
  if (!secret) return { ok: false, reason: "The Razorpay webhook secret is not set." };
  if (!signature) return { ok: false, reason: "No signature header." };

  const expected = crypto.createHmac("sha256", secret).update(rawBody).digest("hex");
  const a = Buffer.from(expected, "utf8");
  const b = Buffer.from(String(signature), "utf8");
  if (a.length !== b.length) return { ok: false, reason: "Signature length mismatch." };
  if (!crypto.timingSafeEqual(a, b)) return { ok: false, reason: "Signature did not match." };
  return { ok: true };
}

/** Rupees, from Razorpay's paise. The only place this division happens. */
export function toRupees(paise) {
  return Math.round(Number(paise) || 0) / 100;
}

/** How the customer actually paid, mapped onto our PAYMENT_METHODS. */
export function methodFromRazorpay(method) {
  switch (method) {
    case "upi":
      return "UPI";
    case "card":
      return "Card";
    case "netbanking":
      return "Bank transfer";
    case "wallet":
      return "Wallet";
    default:
      return "Payment link";
  }
}

/**
 * Are payments wired up? For the deploy check, so it answers in counts and
 * words, never a key: where the keys come from, test or live, whether
 * Razorpay accepts them (a read-only list of one order — nothing is created
 * and nobody is charged) and whether a webhook secret is set.
 */
export async function razorpayHealth() {
  const fromEnv = razorpayEnvConfigured();
  const creds = await credentials();
  const webhookSecret = process.env.RAZORPAY_WEBHOOK_SECRET || (await savedSecret("razorpayWebhookSecret"));
  const out = {
    keysFrom: creds ? (fromEnv ? "server environment" : "admin settings") : "none",
    mode: creds ? (String(creds.keyId).startsWith("rzp_live_") ? "live" : String(creds.keyId).startsWith("rzp_test_") ? "test" : "unknown") : null,
    webhookSecretFrom: webhookSecret ? (process.env.RAZORPAY_WEBHOOK_SECRET ? "server environment" : "admin settings") : "none",
    keysAccepted: null,
  };
  if (creds) {
    try {
      await call(creds, "/orders?count=1", { method: "GET" });
      out.keysAccepted = true;
    } catch (error) {
      out.keysAccepted = false;
      out.keysProblem = String(error?.message ?? error).slice(0, 120);
    }
  }
  return out;
}

/** Sign a body as Razorpay would, for the webhook self-test. Null without a secret. */
export async function signForSelfTest(rawBody) {
  const secret = process.env.RAZORPAY_WEBHOOK_SECRET || (await savedSecret("razorpayWebhookSecret"));
  return secret ? crypto.createHmac("sha256", secret).update(rawBody).digest("hex") : null;
}
