import crypto from "node:crypto";

/**
 * The pure parts of the TechYaadi link: key format, webhook signatures,
 * secret sealing and the address check. No database here, so it is tested
 * directly and TechYaadi's side can copy `verifySignature` as it is.
 */

export const KEY_PREFIX = "yg_";
export const WEBHOOK_EVENTS = [
  "booking.confirmed",
  "payout.recorded",
  "lead.bought",
  "lead.credited",
  "lead.offered",
  "departure.approved",
  "departure.returned",
];
// How old a signed delivery may be before the receiver should refuse it.
export const SIGNATURE_TOLERANCE_SECONDS = 300;

export const hashKey = (key) => crypto.createHash("sha256").update(String(key)).digest("hex");

/** A new API key: shown to the agent once; only its hash is stored. */
export function newApiKey() {
  const key = KEY_PREFIX + crypto.randomBytes(24).toString("base64url");
  return { key, prefix: key.slice(0, 10), keyHash: hashKey(key) };
}

export const bearerKey = (header) => {
  const m = /^Bearer\s+(\S+)$/i.exec(String(header ?? "").trim());
  return m && m[1].startsWith(KEY_PREFIX) ? m[1] : null;
};

export const newSigningSecret = () => "whsec_" + crypto.randomBytes(24).toString("base64url");

/** `t=<unix seconds>,v1=<hex HMAC-SHA256 of "<t>.<body>">`, like Stripe's. */
export function signBody(secret, body, now = Date.now()) {
  const t = Math.floor(now / 1000);
  const v1 = crypto.createHmac("sha256", secret).update(`${t}.${body}`).digest("hex");
  return `t=${t},v1=${v1}`;
}

export function verifySignature(secret, body, header, now = Date.now()) {
  const parts = Object.fromEntries(
    String(header ?? "")
      .split(",")
      .map((p) => p.split("=", 2))
      .filter((p) => p.length === 2),
  );
  const t = Number(parts.t);
  if (!Number.isInteger(t) || !parts.v1) return false;
  if (Math.abs(now / 1000 - t) > SIGNATURE_TOLERANCE_SECONDS) return false;
  const want = crypto.createHmac("sha256", secret).update(`${t}.${body}`).digest();
  const got = Buffer.from(parts.v1, "hex");
  return got.length === want.length && crypto.timingSafeEqual(got, want);
}

/** AES-256-GCM with YAADIGO_SECRETS_KEY (32 bytes, base64 or hex). */
export function secretsKey(env = process.env) {
  const raw = String(env.YAADIGO_SECRETS_KEY ?? "").trim();
  if (!raw) return null;
  const buf = /^[0-9a-f]{64}$/i.test(raw) ? Buffer.from(raw, "hex") : Buffer.from(raw, "base64");
  return buf.length === 32 ? buf : null;
}

export function seal(plain, key) {
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv("aes-256-gcm", key, iv);
  const data = Buffer.concat([c.update(String(plain), "utf8"), c.final()]);
  return ["v1", iv.toString("base64url"), c.getAuthTag().toString("base64url"), data.toString("base64url")].join(".");
}

export function unseal(sealed, key) {
  const [v, iv, tag, data] = String(sealed).split(".");
  if (v !== "v1") throw new Error("Unknown sealed format");
  const d = crypto.createDecipheriv("aes-256-gcm", key, Buffer.from(iv, "base64url"));
  d.setAuthTag(Buffer.from(tag, "base64url"));
  return Buffer.concat([d.update(Buffer.from(data, "base64url")), d.final()]).toString("utf8");
}

/** Private, loopback and link-local addresses an outside URL must not reach. */
export function isPrivateAddress(ip) {
  const s = String(ip).toLowerCase();
  if (s.includes(":")) {
    if (s === "::1" || s === "::") return true;
    if (s.startsWith("::ffff:")) return isPrivateAddress(s.slice(7));
    return /^(fc|fd|fe8|fe9|fea|feb)/.test(s);
  }
  const [a, b] = s.split(".").map(Number);
  return (
    a === 10 || a === 127 || a === 0 ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) ||
    (a === 100 && b >= 64 && b <= 127)
  );
}

/** A webhook address: https, a real host name, no private network. */
export function webhookUrlProblem(input) {
  let url;
  try {
    url = new URL(String(input ?? "").trim());
  } catch {
    return "Enter a full address starting with https://";
  }
  if (url.protocol !== "https:") return "The address must start with https://";
  if (url.username || url.password) return "Leave the user name and password out of the address.";
  const host = url.hostname.replace(/^\[|\]$/g, "");
  if (host === "localhost" || /\.(local|internal|localhost)$/.test(host)) return "Use a public address.";
  if (/^[\d.]+$/.test(host) || host.includes(":")) return isPrivateAddress(host) ? "Use a public address." : "Use a host name, not a bare IP address.";
  if (!host.includes(".")) return "Use a public address.";
  return null;
}

/** What an agent's system receives for one event. Only fields for them. */
export function webhookPayload(event) {
  const p = event.payload ?? {};
  const data = {
    reference: p.reference ?? null,
    summary: p.summary ?? null,
    message: p.agentMessage ?? null,
    bookingId: event.bookingId ?? p.bookingId ?? null,
    amount: Number.isFinite(event.amount) ? event.amount : null,
  };
  if (event.type === "booking.confirmed") {
    data.customer = { name: p.customerName ?? null, phone: p.customerPhone ?? null, email: p.customerEmail ?? null };
  }
  if (p.purchaseId) data.purchaseId = p.purchaseId;
  return { id: event.id, type: event.type, at: event.at, data };
}
