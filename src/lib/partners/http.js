import "server-only";

import { describeDbError } from "@/db";
import { PartnerError } from "@/lib/partners/agents";

/** Run a route body and turn a PartnerError into its status and message. */
export async function respond(fn) {
  try {
    const result = await fn();
    return result instanceof Response ? result : Response.json(result ?? { ok: true });
  } catch (error) {
    if (error instanceof PartnerError) {
      return Response.json({ message: error.message }, { status: error.status });
    }
    console.error("[partners]", error);
    return Response.json(
      { message: describeDbError(error) ?? "Something went wrong on our side. Please try again." },
      { status: 500 }
    );
  }
}

export async function readJson(request) {
  try {
    return await request.json();
  } catch {
    throw new PartnerError("The request was empty or not JSON.");
  }
}

export function clientIp(request) {
  return (
    request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    request.headers.get("x-real-ip") ||
    null
  );
}

/**
 * A per-instance brake on repeated attempts: enough to stop a script
 * hammering sign-in or sign-up, without a shared store.
 */
export function createBrake({ max, windowMs }) {
  const hits = new Map();
  return {
    blocked(key) {
      const now = Date.now();
      const recent = (hits.get(key) ?? []).filter((t) => now - t < windowMs);
      hits.set(key, recent);
      return recent.length >= max;
    },
    hit(key) {
      hits.set(key, [...(hits.get(key) ?? []), Date.now()]);
    },
  };
}
