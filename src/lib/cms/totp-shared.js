import crypto from "node:crypto";

// Two-step sign-in for staff: time-based codes (RFC 6238) from any
// authenticator app, plus one-time recovery codes for a lost phone.
// Pure functions only, so they are tested without a database.

const ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
export const STEP_SECONDS = 30;
const DIGITS = 6;

export function base32Encode(buf) {
  let bits = 0;
  let value = 0;
  let out = "";
  for (const byte of buf) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      out += ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) out += ALPHABET[(value << (5 - bits)) & 31];
  return out;
}

export function base32Decode(text) {
  const clean = String(text).toUpperCase().replace(/[\s=-]/g, "");
  let bits = 0;
  let value = 0;
  const out = [];
  for (const ch of clean) {
    const idx = ALPHABET.indexOf(ch);
    if (idx < 0) throw new Error("Not base32");
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  return Buffer.from(out);
}

export function newTotpSecret() {
  return base32Encode(crypto.randomBytes(20));
}

export function stepAt(nowMs) {
  return Math.floor(nowMs / 1000 / STEP_SECONDS);
}

export function totpForStep(secret, step, digits = DIGITS) {
  const key = Buffer.isBuffer(secret) ? secret : base32Decode(secret);
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(step));
  const mac = crypto.createHmac("sha1", key).update(counter).digest();
  const offset = mac[mac.length - 1] & 15;
  const bin = (mac.readUInt32BE(offset) & 0x7fffffff) % 10 ** digits;
  return String(bin).padStart(digits, "0");
}

/**
 * The step a code belongs to, or null. Accepts one step either side for clock
 * drift, and never a step at or before `lastStep`, so a code that was already
 * used (or seen over someone's shoulder) cannot be replayed.
 */
export function verifyTotp(secret, code, { now = Date.now(), lastStep = null, window = 1 } = {}) {
  const typed = String(code ?? "").replace(/\s/g, "");
  if (!/^\d{6}$/.test(typed)) return null;
  const current = stepAt(now);
  for (let delta = -window; delta <= window; delta++) {
    const step = current + delta;
    if (lastStep !== null && step <= lastStep) continue;
    const want = Buffer.from(totpForStep(secret, step));
    if (crypto.timingSafeEqual(want, Buffer.from(typed))) return step;
  }
  return null;
}

export function otpauthUri({ secret, account, issuer = "YaadiGo Admin" }) {
  const label = encodeURIComponent(`${issuer}:${account}`);
  return `otpauth://totp/${label}?secret=${secret}&issuer=${encodeURIComponent(issuer)}&algorithm=SHA1&digits=${DIGITS}&period=${STEP_SECONDS}`;
}

/** The secret as people type it: groups of four. */
export function groupSecret(secret) {
  return String(secret).match(/.{1,4}/g).join(" ");
}

export const RECOVERY_COUNT = 8;

export function newRecoveryCodes(count = RECOVERY_COUNT) {
  return Array.from({ length: count }, () => {
    const raw = base32Encode(crypto.randomBytes(5)).toLowerCase();
    return `${raw.slice(0, 4)}-${raw.slice(4, 8)}`;
  });
}

export function hashRecovery(code) {
  const clean = String(code ?? "").toLowerCase().replace(/[^a-z2-7]/g, "");
  return crypto.createHash("sha256").update(clean).digest("hex");
}

/** YAADIGO_ADMIN_MFA=required makes every staff account set it up. Default: optional. */
export function mfaRequired(env = process.env) {
  return String(env.YAADIGO_ADMIN_MFA ?? "").trim().toLowerCase() === "required";
}
