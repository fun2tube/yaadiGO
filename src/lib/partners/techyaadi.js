import "server-only";

import { lookup } from "node:dns/promises";
import { and, desc, eq, isNull } from "drizzle-orm";
import { requireDb } from "@/db";
import { agentApiKeys, agentWebhooks, agents } from "@/db/schema";
import { createRecord } from "@/lib/cms/records";
import { PartnerError, logActivity } from "@/lib/partners/agents";
import {
  WEBHOOK_EVENTS,
  bearerKey,
  hashKey,
  isPrivateAddress,
  newApiKey,
  newSigningSecret,
  seal,
  secretsKey,
  signBody,
  unseal,
  webhookPayload,
  webhookUrlProblem,
} from "@/lib/partners/techyaadi-shared";

/**
 * The link between YaadiGo and an agent's own systems, most often the
 * TechYaadi website and CRM sold to them separately.
 *
 * Two directions:
 * - pull: the agent's system reads /api/v1 with an API key;
 * - push: YaadiGo posts each event about the agent to their webhook address,
 *   signed, through the outbox so a down server gets retries.
 */

export const MAX_KEYS = 5;

// ---------------------------------------------------------------------------
// Interest
// ---------------------------------------------------------------------------

export async function setTechyaadiInterest(agentId, want) {
  const db = requireDb();
  const [row] = await db
    .update(agents)
    .set({ techyaadiInterestAt: want ? new Date() : null, updatedAt: new Date() })
    .where(eq(agents.id, agentId))
    .returning({ at: agents.techyaadiInterestAt, contactName: agents.contactName });
  if (!row) throw new PartnerError("Please sign in again.", 401);
  if (want) await logActivity(db, agentId, "techyaadi.interest", { actorName: row.contactName });
  return { interestedAt: row.at };
}

// ---------------------------------------------------------------------------
// API keys
// ---------------------------------------------------------------------------

const publicKey = (k) => ({ id: k.id, label: k.label, prefix: k.prefix, lastUsedAt: k.lastUsedAt, createdAt: k.createdAt });

export async function listApiKeys(agentId) {
  const rows = await requireDb()
    .select()
    .from(agentApiKeys)
    .where(and(eq(agentApiKeys.agentId, agentId), isNull(agentApiKeys.revokedAt)))
    .orderBy(desc(agentApiKeys.createdAt));
  return rows.map(publicKey);
}

/** Returns the key itself once; it is never readable again. */
export async function createApiKey(agentId, label) {
  const name = String(label ?? "").trim().slice(0, 60) || "TechYaadi CRM";
  const db = requireDb();
  return db.transaction(async (tx) => {
    const [agent] = await tx.select().from(agents).where(eq(agents.id, agentId)).for("update");
    if (!agent || agent.status !== "approved") throw new PartnerError("Keys open once your account is approved.", 403);
    const live = await tx
      .select({ id: agentApiKeys.id })
      .from(agentApiKeys)
      .where(and(eq(agentApiKeys.agentId, agentId), isNull(agentApiKeys.revokedAt)));
    if (live.length >= MAX_KEYS) throw new PartnerError(`You can have ${MAX_KEYS} keys. Remove one you no longer use first.`, 409);
    const k = newApiKey();
    const [row] = await tx.insert(agentApiKeys).values({ agentId, label: name, prefix: k.prefix, keyHash: k.keyHash }).returning();
    await logActivity(tx, agentId, "apikey.created", { actorName: agent.contactName, note: `${name} · ${k.prefix}…` });
    return { ...publicKey(row), key: k.key };
  });
}

export async function revokeApiKey(agentId, keyId) {
  const [row] = await requireDb()
    .update(agentApiKeys)
    .set({ revokedAt: new Date(), updatedAt: new Date() })
    .where(and(eq(agentApiKeys.id, String(keyId ?? "")), eq(agentApiKeys.agentId, agentId), isNull(agentApiKeys.revokedAt)))
    .returning();
  if (!row) throw new PartnerError("No such key.", 404);
  return { ok: true };
}

/** The approved agent a request's key belongs to, or null. */
export async function agentForRequest(request, { now = Date.now() } = {}) {
  const key = bearerKey(request.headers.get("authorization"));
  if (!key) return null;
  const db = requireDb();
  const [hit] = await db
    .select({ key: agentApiKeys, agent: agents })
    .from(agentApiKeys)
    .innerJoin(agents, eq(agents.id, agentApiKeys.agentId))
    .where(and(eq(agentApiKeys.keyHash, hashKey(key)), isNull(agentApiKeys.revokedAt)));
  if (!hit || hit.agent.status !== "approved") return null;
  // Written at most every few minutes, so a busy sync doesn't write a row per call.
  const last = hit.key.lastUsedAt ? new Date(hit.key.lastUsedAt).getTime() : 0;
  if (now - last > 5 * 60_000) {
    await db.update(agentApiKeys).set({ lastUsedAt: new Date(now) }).where(eq(agentApiKeys.id, hit.key.id));
  }
  return hit.agent;
}

// ---------------------------------------------------------------------------
// Webhook
// ---------------------------------------------------------------------------

const publicHook = (h) =>
  h && { id: h.id, url: h.url, status: h.status, lastDeliveredAt: h.lastDeliveredAt, lastError: h.lastError, createdAt: h.createdAt };

export const webhooksConfigured = (env = process.env) => Boolean(secretsKey(env));

export async function webhookFor(agentId) {
  const [row] = await requireDb().select().from(agentWebhooks).where(eq(agentWebhooks.agentId, agentId));
  return publicHook(row ?? null);
}

/**
 * Set or change the address. A new signing secret is made the first time and
 * whenever `rotate` is set, and returned once.
 */
export async function saveWebhook(agentId, { url, rotate = false }) {
  const problem = webhookUrlProblem(url);
  if (problem) throw new PartnerError(problem);
  const key = secretsKey();
  if (!key) throw new PartnerError("Webhooks aren't switched on yet. Ask the YaadiGo team.", 503);
  const clean = new URL(String(url).trim()).toString();
  const db = requireDb();
  const [existing] = await db.select().from(agentWebhooks).where(eq(agentWebhooks.agentId, agentId));
  let secret = null;
  if (!existing) {
    secret = newSigningSecret();
    const [row] = await db.insert(agentWebhooks).values({ agentId, url: clean, secretEnc: seal(secret, key) }).returning();
    return { webhook: publicHook(row), secret };
  }
  const set = { url: clean, status: "active", lastError: null, updatedAt: new Date() };
  if (rotate) {
    secret = newSigningSecret();
    set.secretEnc = seal(secret, key);
  }
  const [row] = await db.update(agentWebhooks).set(set).where(eq(agentWebhooks.id, existing.id)).returning();
  return { webhook: publicHook(row), secret };
}

export async function removeWebhook(agentId) {
  await requireDb().delete(agentWebhooks).where(eq(agentWebhooks.agentId, agentId));
  return { ok: true };
}

/** Subscriber for every event: queue a signed delivery for the agent named on it. */
export async function queueAgentWebhook(event) {
  const agentId = event?.payload?.agentId;
  if (!agentId || !WEBHOOK_EVENTS.includes(event.type)) return null;
  const [hook] = await requireDb().select().from(agentWebhooks).where(eq(agentWebhooks.agentId, agentId));
  if (!hook || hook.status !== "active") return null;
  return createRecord("outbox", {
    channel: "webhook",
    to: agentId,
    subject: null,
    body: JSON.stringify(webhookPayload(event)),
    event: event.type,
    status: "queued",
    reason: null,
    attempts: 0,
    sentAt: null,
    bookingId: event.bookingId ?? null,
  });
}

async function refusePrivate(hostname, resolve) {
  const host = hostname.replace(/^\[|\]$/g, "");
  const addresses = await resolve(host, { all: true });
  if (!addresses.length || addresses.some((a) => isPrivateAddress(a.address))) {
    throw new Error("The webhook address points at a private network");
  }
}

/** One outbox row out to the agent's address. Throws on anything but a 2xx. */
/**
 * @param {any} row
 * @param {{ fetchImpl?: (url: URL, init: any) => Promise<Response>, resolve?: (host: string, opts?: any) => Promise<any>, now?: number }} [options]
 */
export async function deliverWebhook(row, { fetchImpl = fetch, resolve = lookup, now = Date.now() } = {}) {
  const db = requireDb();
  const [hook] = await db.select().from(agentWebhooks).where(eq(agentWebhooks.agentId, row.to));
  if (!hook) throw new Error("The agent removed their webhook");
  if (hook.status !== "active") throw new Error("The agent's webhook is paused");
  const key = secretsKey();
  if (!key) throw new Error("YAADIGO_SECRETS_KEY is not set");
  const url = new URL(hook.url);
  await refusePrivate(url.hostname, resolve);
  try {
    const response = await fetchImpl(url, {
      method: "POST",
      redirect: "manual",
      headers: {
        "Content-Type": "application/json",
        "User-Agent": "YaadiGo-Webhooks/1",
        "X-YaadiGo-Event": row.event ?? "",
        "X-YaadiGo-Delivery": row.id,
        "X-YaadiGo-Signature": signBody(unseal(hook.secretEnc, key), row.body, now),
      },
      body: row.body,
      signal: AbortSignal.timeout(10_000),
    });
    if (response.status < 200 || response.status >= 300) throw new Error(`The agent's server answered ${response.status}`);
    await db.update(agentWebhooks).set({ lastDeliveredAt: new Date(now), lastError: null }).where(eq(agentWebhooks.id, hook.id));
  } catch (error) {
    await db
      .update(agentWebhooks)
      .set({ lastError: String(error?.message ?? error).slice(0, 200) })
      .where(eq(agentWebhooks.id, hook.id));
    throw error;
  }
}
