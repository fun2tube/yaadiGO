import "server-only";
import { clientIp } from "@/lib/client-ip";

import { and, desc, eq, lt } from "drizzle-orm";
import { getDb } from "@/db";
import { auditLog } from "@/db/schema";

/**
 * The audit log: sign-ins, access changes and money actions, with who did
 * them. Append-only in the database. Writing an entry never fails the action
 * it records; a lost entry is logged to the server console instead.
 */

export const AUDIT_LABELS = {
  "signin.ok": "Signed in",
  "signin.failed": "Sign-in failed",
  "signin.code_failed": "Wrong two-step code",
  "signin.recovery_used": "Signed in with a recovery code",
  "signout": "Signed out",
  "mfa.on": "Turned on two-step sign-in",
  "mfa.off": "Turned off two-step sign-in",
  "mfa.reset": "Reset someone's two-step sign-in",
  "team.invited": "Invited a team member",
  "team.approved": "Approved a team member",
  "team.suspended": "Suspended a team member",
  "team.reactivated": "Reactivated a team member",
  "team.practice_on": "Created or reset the practice account",
  "team.practice_off": "Turned off the practice account",
  "team.changed": "Changed a team member's role or access",
  "partner.changed": "Changed a partner agent",
  "partner.credits": "Added lead credits",
  "payout.recorded": "Recorded a payout",
  "payment.recorded": "Recorded a payment",
  "payment.refunded": "Sent a refund",
  "blog.save": "Saved a blog post",
  "coupon.save": "Saved a coupon",
  "coupon.delete": "Deleted a coupon",
  "deals.save": "Changed the automatic deals",
  "promos.save": "Changed the home page promos",
  "review.moderate": "Approved or hid a review",
  "lead.settings": "Changed the lead settings",
  "site-settings.save": "Changed the site settings",
};

export function requestIp(request) {
  const h = request?.headers;
  if (!h) return null;
  return clientIp(h);
}

/**
 * @param {{ action: string, actor?: { id?: string, name?: string | null, email?: string | null } | null, target?: { type: string, id: string | null } | null, detail?: Record<string, unknown>, request?: Request | null }} entry
 */
export async function audit({ action, actor = null, target = null, detail = {}, request = null }) {
  const db = getDb();
  if (!db) return null;
  try {
    const [row] = await db
      .insert(auditLog)
      .values({
        action,
        actorId: actor?.id ?? null,
        actorName: actor ? actor.name ?? actor.email ?? null : null,
        targetType: target?.type ?? null,
        targetId: target?.id ?? null,
        detail,
        ip: requestIp(request),
      })
      .returning();
    return row;
  } catch (error) {
    console.error(`[audit] could not record "${action}"`, error);
    return null;
  }
}

/** Newest first. `before` is the `at` of the last row shown, for paging. */
/** @param {{ limit?: number, actorId?: string, action?: string, before?: string | Date }} [filter] */
export async function listAudit({ limit = 100, actorId, action, before } = {}) {
  const db = getDb();
  if (!db) return [];
  const where = [
    actorId ? eq(auditLog.actorId, actorId) : null,
    action ? eq(auditLog.action, action) : null,
    before ? lt(auditLog.at, new Date(before)) : null,
  ].filter(Boolean);
  return db
    .select()
    .from(auditLog)
    .where(where.length ? and(...where) : undefined)
    .orderBy(desc(auditLog.at))
    .limit(Math.min(500, limit));
}
