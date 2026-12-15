import "server-only";

import crypto from "node:crypto";
import { cookies } from "next/headers";

import { getAgent } from "@/lib/partners/agents";

/**
 * Partner sign-in: a signed cookie carrying the agent id, the same shape as
 * the staff session (lib/cms/auth.js) but a different cookie and a different
 * signing key, so a partner cookie can never pass as a staff one or the
 * other way round.
 */

export const PARTNER_COOKIE = "yaadigo_partner";
const MAX_AGE_SECONDS = 60 * 60 * 24 * 14;

function key() {
  const value = process.env.ADMIN_SESSION_SECRET;
  if (!value || value.length < 16) return null;
  // Domain separation: the same secret, a different key.
  return crypto.createHmac("sha256", value).update("yaadigo-partner-session-v1").digest();
}

export function partnerSignInConfigured() {
  return Boolean(key());
}

function sign(payload) {
  return crypto.createHmac("sha256", key()).update(payload).digest("base64url");
}

function safeEqual(a, b) {
  const left = Buffer.from(String(a));
  const right = Buffer.from(String(b));
  if (left.length !== right.length) return false;
  return crypto.timingSafeEqual(left, right);
}

export function createPartnerSessionValue(agentId, now = Date.now()) {
  const payload = `${agentId}.${now + MAX_AGE_SECONDS * 1000}`;
  return `${payload}.${sign(payload)}`;
}

export function readPartnerSessionValue(value, now = Date.now()) {
  if (!value || !key()) return null;
  const parts = String(value).split(".");
  if (parts.length !== 3) return null;
  const [agentId, expires, signature] = parts;
  if (!safeEqual(signature, sign(`${agentId}.${expires}`))) return null;
  if (Number(expires) < now) return null;
  return { agentId };
}

export const PARTNER_SESSION_OPTIONS = {
  httpOnly: true,
  sameSite: "lax",
  path: "/",
  maxAge: MAX_AGE_SECONDS,
  secure: process.env.NODE_ENV === "production",
};

/** The signed-in partner, read fresh so a suspension or removal bites at once. */
export async function currentAgent() {
  const jar = await cookies();
  const session = readPartnerSessionValue(jar.get(PARTNER_COOKIE)?.value);
  if (!session) return null;
  const agent = await getAgent(session.agentId);
  if (!agent || agent.status === "removed") return null;
  return agent;
}

export async function startPartnerSession(agentId) {
  const jar = await cookies();
  jar.set(PARTNER_COOKIE, createPartnerSessionValue(agentId), PARTNER_SESSION_OPTIONS);
}

export async function endPartnerSession() {
  const jar = await cookies();
  jar.delete(PARTNER_COOKIE);
}

/** For route handlers: { agent } or { denied }. */
export async function authorisePartner({ approved = false } = {}) {
  const agent = await currentAgent();
  if (!agent) return { denied: Response.json({ message: "Please sign in again." }, { status: 401 }) };
  if (approved && agent.status !== "approved") {
    return {
      denied: Response.json(
        { message: agent.status === "suspended" ? "Your account is paused. Talk to the YaadiGo team." : "Your account is still under review." },
        { status: 403 }
      ),
    };
  }
  return { agent };
}
