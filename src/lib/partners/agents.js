import "server-only";

import { and, asc, desc, eq, inArray, isNull, sql } from "drizzle-orm";
import { z } from "zod";

import { requireDb } from "@/db";
import { AGENT_NEWS, agentNewsHref } from "@/lib/partners/view";
import { PAPER_MAX_EDGE, PAPER_QUALITY, compressImage } from "@/lib/image-compress";
import { agentActivity, agentDocuments, agents, tripAgents, trips } from "@/db/schema";
import { hashPassword, passwordProblem, verifyPassword } from "@/lib/cms/users";
import {
  AGREEMENT_VERSION,
  KYC_KINDS,
  KYC_VALUES,
  MAX_COMMISSION_BPS,
  MAX_DOCUMENTS,
  MAX_FILE_BYTES,
  MIN_COMMISSION_BPS,
  REQUIRED_KYC,
  formatPercent,
  formatCommission,
  checkFixedFee,
  kycProgress,
  checkGstin,
} from "@/lib/partners/agents-shared";

export * from "@/lib/partners/agents-shared";

/**
 * Partner agents and who runs which trip (marketplace phase 1, step 1).
 *
 * YaadiGo owns the trip page and sells the seats; one partner agent runs each
 * trip on the ground, with a named backup. This file is the whole of that
 * relationship: an agent applies, uploads their papers, staff check them and
 * approve, staff assign the agent to a trip, and the agent accepts the trip
 * agreement before the assignment goes live.
 *
 * Postgres enforces the hard rules (one live main and one live backup per
 * trip, commission inside 15 to 20%, an active assignment always has an
 * accepted agreement). This file gives the readable reasons.
 *
 * Money is basis points here: 1500 = 15%.
 */

/** What the bytes must start with, per type: the browser's word for a type is not enough. */
const ALLOWED_MIME = {
  "application/pdf": (b) => b.subarray(0, 5).toString("latin1") === "%PDF-",
  "image/jpeg": (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff,
  "image/png": (b) => b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])),
  "image/webp": (b) => b.subarray(0, 4).toString("latin1") === "RIFF" && b.subarray(8, 12).toString("latin1") === "WEBP",
};

export class PartnerError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.name = "PartnerError";
    this.status = status;
  }
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function normaliseEmail(email) {
  return String(email ?? "").trim().toLowerCase();
}

function digitsOf(phone) {
  return String(phone ?? "").replace(/\D/g, "");
}

/** Never let a hash leave this module. */
export function publicAgent(agent) {
  if (!agent) return null;
  const { passwordHash, resetTokenHash, resetExpiresAt, ...rest } = agent;
  return rest;
}

export async function logActivity(db, agentId, type, { actorName = null, tripSlug = null, note = null } = {}) {
  await db.insert(agentActivity).values({ agentId, type, actorName, tripSlug, note });
  // News for the agent also goes to their phone, if they turned alerts on.
  // Loaded lazily and never awaited: a push problem must not touch the change.
  const news = AGENT_NEWS[type];
  if (news) {
    import("@/lib/crm/push")
      .then(({ pushToUser, agentPushId }) =>
        pushToUser(agentPushId(agentId), { title: news.title, body: note ? String(note).slice(0, 180) : "", href: agentNewsHref(type) })
      )
      .catch(() => {});
  }
}

const docColumns = {
  id: agentDocuments.id,
  agentId: agentDocuments.agentId,
  kind: agentDocuments.kind,
  fileName: agentDocuments.fileName,
  mime: agentDocuments.mime,
  sizeBytes: agentDocuments.sizeBytes,
  expiresOn: agentDocuments.expiresOn,
  status: agentDocuments.status,
  reviewNote: agentDocuments.reviewNote,
  reviewedByName: agentDocuments.reviewedByName,
  reviewedAt: agentDocuments.reviewedAt,
  createdAt: agentDocuments.createdAt,
};

// ---------------------------------------------------------------------------
// Applying and signing in
// ---------------------------------------------------------------------------

const optionalText = (max) =>
  z
    .string()
    .max(max)
    .transform((v) => v.trim() || null)
    .nullable()
    .optional();

export const ApplicationSchema = z.object({
  businessName: z.string().trim().min(2, "What is your company called?").max(160),
  contactName: z.string().trim().min(2, "Who should we talk to?").max(120),
  email: z.string().trim().email("That email doesn't look right.").max(160),
  phone: z
    .string()
    .trim()
    .refine((v) => {
      const d = digitsOf(v);
      return d.length >= 10 && d.length <= 13;
    }, "Give a 10-digit mobile number."),
  city: optionalText(80),
  regions: z.array(z.string().trim().min(2).max(60)).max(12).default([]),
  yearsInBusiness: z.number().int().min(0).max(80).nullable().optional(),
  website: optionalText(300),
  about: optionalText(1500),
  // Optional at sign-up. A GSTIN, if typed, must pass checkGstin; ticking
  // "below the threshold" instead records that they have none.
  gstin: optionalText(30),
  gstBelowThreshold: z.boolean().optional().default(false),
  password: z.string(),
});

/**
 * The GST columns from what the agent typed. A GSTIN wins over the
 * threshold box (they can't be both); neither leaves it "unknown", to be
 * settled before the first payout.
 */
export function gstFields({ gstin, gstBelowThreshold }) {
  if (gstin) {
    const checked = checkGstin(gstin);
    if (checked.problem) throw new PartnerError(checked.problem);
    return { gstin: checked.gstin, gstStatus: "registered" };
  }
  return { gstin: null, gstStatus: gstBelowThreshold ? "below_threshold" : "unknown" };
}

export async function applyAsAgent(input) {
  const parsed = ApplicationSchema.safeParse(input);
  if (!parsed.success) throw new PartnerError(parsed.error.issues[0].message);
  const data = parsed.data;
  const problem = passwordProblem(data.password);
  if (problem) throw new PartnerError(problem);

  const db = requireDb();
  const email = normaliseEmail(data.email);
  const [existing] = await db
    .select({ id: agents.id })
    .from(agents)
    .where(sql`lower(${agents.email}) = ${email}`)
    .limit(1);
  if (existing) {
    throw new PartnerError("There's already a partner account with that email. Sign in instead.", 409);
  }

  const gst = gstFields(data);
  if (gst.gstin) {
    const [taken] = await db.select({ id: agents.id }).from(agents).where(eq(agents.gstin, gst.gstin)).limit(1);
    if (taken) throw new PartnerError("That GSTIN is already on a partner account. Sign in instead.", 409);
  }

  const passwordHash = await hashPassword(data.password);
  return db.transaction(async (tx) => {
    const [agent] = await tx
      .insert(agents)
      .values({
        businessName: data.businessName,
        contactName: data.contactName,
        email,
        phone: data.phone,
        city: data.city ?? null,
        regions: [...new Set(data.regions)],
        yearsInBusiness: data.yearsInBusiness ?? null,
        website: data.website ?? null,
        about: data.about ?? null,
        ...gst,
        passwordHash,
      })
      .returning();
    await logActivity(tx, agent.id, "applied", { actorName: data.contactName });
    return publicAgent(agent);
  });
}

/** Returns { agent } or { error } with a stable code; the route decides what to say. */
export async function signInAgent(email, password) {
  const db = requireDb();
  const [record] = await db
    .select()
    .from(agents)
    .where(sql`lower(${agents.email}) = ${normaliseEmail(email)}`)
    .limit(1);

  if (!record || !record.passwordHash) {
    // Same cost as a wrong password, so timing does not reveal which emails exist.
    await verifyPassword(password ?? "", "scrypt$AAAAAAAAAAAAAAAAAAAAAA==$AAAA");
    return { error: "credentials" };
  }
  if (!(await verifyPassword(password, record.passwordHash))) return { error: "credentials" };
  if (record.status === "removed") return { error: "removed" };

  await db.update(agents).set({ lastSignInAt: new Date() }).where(eq(agents.id, record.id));
  return { agent: publicAgent(record) };
}

export async function getAgent(id) {
  if (!id) return null;
  const db = requireDb();
  const [agent] = await db.select().from(agents).where(eq(agents.id, id)).limit(1);
  return publicAgent(agent);
}

export async function listAgents({ status } = {}) {
  const db = requireDb();
  const rows = await db
    .select()
    .from(agents)
    .where(status ? eq(agents.status, status) : undefined)
    .orderBy(desc(agents.createdAt));
  if (rows.length === 0) return [];

  const ids = rows.map((r) => r.id);
  const docs = await db
    .select({ agentId: agentDocuments.agentId, kind: agentDocuments.kind, status: agentDocuments.status })
    .from(agentDocuments)
    .where(inArray(agentDocuments.agentId, ids));
  const live = await db
    .select({ agentId: tripAgents.agentId, role: tripAgents.role, status: tripAgents.status })
    .from(tripAgents)
    .where(and(inArray(tripAgents.agentId, ids), isNull(tripAgents.endedAt)));

  return rows.map((row) => {
    const mine = docs.filter((d) => d.agentId === row.id);
    return {
      ...publicAgent(row),
      kyc: kycProgress(mine),
      trips: {
        main: live.filter((l) => l.agentId === row.id && l.role === "main").length,
        backup: live.filter((l) => l.agentId === row.id && l.role === "backup").length,
        pending: live.filter((l) => l.agentId === row.id && l.status === "pending").length,
      },
    };
  });
}

// ---------------------------------------------------------------------------
// KYC papers
// ---------------------------------------------------------------------------

export async function listDocuments(agentId) {
  const db = requireDb();
  return db
    .select(docColumns)
    .from(agentDocuments)
    .where(eq(agentDocuments.agentId, agentId))
    .orderBy(asc(agentDocuments.kind), desc(agentDocuments.createdAt));
}

export async function addDocument(agentId, { kind, fileName, mime, bytes, expiresOn = null }) {
  if (!KYC_VALUES.includes(kind)) throw new PartnerError("Pick which paper this is.");
  const check = ALLOWED_MIME[mime];
  if (!check) throw new PartnerError("Upload a PDF, JPG, PNG or WebP file.");
  const buffer = Buffer.from(bytes ?? []);
  if (buffer.length === 0) throw new PartnerError("That file is empty.");
  if (buffer.length > MAX_FILE_BYTES) throw new PartnerError("Keep each file under 5 MB.");
  // The browser's word for the type is not enough; look at the bytes.
  if (!check(buffer)) throw new PartnerError("That file isn't what its name says. Upload the original PDF or photo.");
  if (expiresOn && !/^\d{4}-\d{2}-\d{2}$/.test(expiresOn)) throw new PartnerError("Use a date for the expiry.");

  const db = requireDb();
  const agent = await getAgent(agentId);
  if (!agent) throw new PartnerError("No such partner.", 404);
  if (agent.status === "removed") throw new PartnerError("This partner account is closed.", 403);

  const [{ count }] = await db
    .select({ count: sql`count(*)::int` })
    .from(agentDocuments)
    .where(eq(agentDocuments.agentId, agentId));
  if (count >= MAX_DOCUMENTS) throw new PartnerError("That's the most papers one account can hold. Ask us to clear old ones.");

  let safeName = String(fileName ?? "document").replace(/[^\w.\- ]+/g, "_").slice(0, 120) || "document";
  // A photo of a paper is shrunk like every other photo, with more detail
  // kept so the text stays readable. PDFs are stored as sent.
  let stored = buffer;
  let storedMime = mime;
  if (mime.startsWith("image/")) {
    const small = await compressImage(buffer, { maxEdge: PAPER_MAX_EDGE, quality: PAPER_QUALITY }).catch(() => null);
    if (!small) throw new PartnerError("That photo couldn't be read. Upload a JPEG, PNG or PDF.");
    stored = small.bytes;
    storedMime = small.type;
    safeName = safeName.replace(/\.(jpe?g|png|webp)$/i, "") + ".webp";
  }
  return db.transaction(async (tx) => {
    const [doc] = await tx
      .insert(agentDocuments)
      .values({ agentId, kind, fileName: safeName, mime: storedMime, sizeBytes: stored.length, data: stored, expiresOn })
      .returning(docColumns);
    await logActivity(tx, agentId, "document.uploaded", { actorName: agent.contactName, note: kind });
    return doc;
  });
}

/** The bytes, for the agent who owns them or for staff. The caller has already checked who is asking. */
export async function getDocumentFile(documentId, { agentId } = {}) {
  const db = requireDb();
  const [doc] = await db.select().from(agentDocuments).where(eq(agentDocuments.id, documentId)).limit(1);
  if (!doc) return null;
  if (agentId && doc.agentId !== agentId) return null;
  return doc;
}

/** An agent may withdraw a paper nobody has checked yet. */
export async function removeOwnDocument(agentId, documentId) {
  const db = requireDb();
  const [doc] = await db
    .delete(agentDocuments)
    .where(
      and(
        eq(agentDocuments.id, documentId),
        eq(agentDocuments.agentId, agentId),
        eq(agentDocuments.status, "pending")
      )
    )
    .returning({ id: agentDocuments.id });
  if (!doc) throw new PartnerError("Only papers still waiting for a check can be removed.", 409);
  return doc;
}

/**
 * A staff check of one paper. Rejecting needs a reason the agent will read.
 * @param {string} documentId
 * @param {{ status: string, note?: string | null, by: string }} review
 */
export async function reviewDocument(documentId, { status, note = null, by }) {
  if (!["verified", "rejected"].includes(status)) throw new PartnerError("Verify it or reject it.");
  if (status === "rejected" && !String(note ?? "").trim()) {
    throw new PartnerError("Say why it was rejected, so the partner knows what to upload.");
  }
  const db = requireDb();
  return db.transaction(async (tx) => {
    const [doc] = await tx
      .update(agentDocuments)
      .set({
        status,
        reviewNote: note ? String(note).trim().slice(0, 500) : null,
        reviewedByName: by ?? null,
        reviewedAt: new Date(),
        updatedAt: new Date(),
      })
      .where(eq(agentDocuments.id, documentId))
      .returning(docColumns);
    if (!doc) throw new PartnerError("That paper no longer exists.", 404);
    await logActivity(tx, doc.agentId, `document.${status}`, { actorName: by, note: [doc.kind, note].filter(Boolean).join(": ") });
    return doc;
  });
}

// ---------------------------------------------------------------------------
// Approval and standing
// ---------------------------------------------------------------------------

/** A fixed fee per booking (rupees) for one trip, or null for the percentage. */
function fixedFee(value) {
  const fee = checkFixedFee(value);
  if (Number.isNaN(fee)) throw new PartnerError("A fixed fee is whole rupees, between ₹1 and ₹1,00,000 per booking.");
  return fee;
}

function checkCommission(bps) {
  const value = Number(bps);
  if (!Number.isInteger(value) || value < MIN_COMMISSION_BPS || value > MAX_COMMISSION_BPS) {
    throw new PartnerError("Commission is between 15% and 20%.");
  }
  return value;
}

export async function approveAgent(id, { by, commissionBps } = {}) {
  const db = requireDb();
  const agent = await getAgent(id);
  if (!agent) throw new PartnerError("No such partner.", 404);
  if (agent.status === "approved") return agent;
  if (agent.status === "removed") throw new PartnerError("A removed partner can't be approved again.", 409);

  const progress = kycProgress(await listDocuments(id));
  if (!progress.complete) {
    const missing = REQUIRED_KYC.filter((k) => progress.byKind[k] !== "verified")
      .map((k) => KYC_KINDS.find((x) => x.value === k).label)
      .join(", ");
    throw new PartnerError(`Check these papers first: ${missing}.`, 409);
  }

  const rate = commissionBps == null ? agent.commissionBps : checkCommission(commissionBps);
  return db.transaction(async (tx) => {
    const [row] = await tx
      .update(agents)
      .set({ status: "approved", statusNote: null, commissionBps: rate, approvedAt: new Date(), approvedByName: by ?? null, updatedAt: new Date() })
      .where(eq(agents.id, id))
      .returning();
    await logActivity(tx, id, agent.status === "suspended" ? "reinstated" : "approved", {
      actorName: by,
      note: formatPercent(rate),
    });
    return publicAgent(row);
  });
}

export async function suspendAgent(id, { by, reason }) {
  if (!String(reason ?? "").trim()) throw new PartnerError("Say why, so the partner and the team know.");
  const db = requireDb();
  return db.transaction(async (tx) => {
    const [row] = await tx
      .update(agents)
      .set({ status: "suspended", statusNote: String(reason).trim().slice(0, 500), updatedAt: new Date() })
      .where(and(eq(agents.id, id), inArray(agents.status, ["applied", "approved"])))
      .returning();
    if (!row) throw new PartnerError("Only an active or applying partner can be suspended.", 409);
    await logActivity(tx, id, "suspended", { actorName: by, note: reason });
    return publicAgent(row);
  });
}

/** Removing is final, and refused while the agent still runs or backs up a trip. */
export async function removeAgent(id, { by, reason }) {
  const db = requireDb();
  const live = await db
    .select({ tripSlug: tripAgents.tripSlug })
    .from(tripAgents)
    .where(and(eq(tripAgents.agentId, id), isNull(tripAgents.endedAt)));
  if (live.length > 0) {
    throw new PartnerError(
      `Move ${live.length === 1 ? "their trip" : `their ${live.length} trips`} to another agent first.`,
      409
    );
  }
  return db.transaction(async (tx) => {
    const [row] = await tx
      .update(agents)
      .set({ status: "removed", statusNote: reason ? String(reason).trim().slice(0, 500) : null, updatedAt: new Date() })
      .where(eq(agents.id, id))
      .returning();
    if (!row) throw new PartnerError("No such partner.", 404);
    await logActivity(tx, id, "removed", { actorName: by, note: reason });
    return publicAgent(row);
  });
}

export async function setAgentCommission(id, { commissionBps, by }) {
  const rate = checkCommission(commissionBps);
  const db = requireDb();
  return db.transaction(async (tx) => {
    const [row] = await tx
      .update(agents)
      .set({ commissionBps: rate, updatedAt: new Date() })
      .where(eq(agents.id, id))
      .returning();
    if (!row) throw new PartnerError("No such partner.", 404);
    await logActivity(tx, id, "commission.changed", { actorName: by, note: formatPercent(rate) });
    return publicAgent(row);
  });
}

export async function agentActivityLog(agentId, { limit = 50 } = {}) {
  const db = requireDb();
  return db
    .select()
    .from(agentActivity)
    .where(eq(agentActivity.agentId, agentId))
    .orderBy(desc(agentActivity.at))
    .limit(limit);
}

// ---------------------------------------------------------------------------
// Trip assignment
// ---------------------------------------------------------------------------

const assignmentColumns = {
  id: tripAgents.id,
  tripSlug: tripAgents.tripSlug,
  agentId: tripAgents.agentId,
  role: tripAgents.role,
  status: tripAgents.status,
  commissionBps: tripAgents.commissionBps,
  commissionFixed: tripAgents.commissionFixed,
  startsOn: tripAgents.startsOn,
  endsOn: tripAgents.endsOn,
  note: tripAgents.note,
  agreementVersion: tripAgents.agreementVersion,
  agreementAcceptedAt: tripAgents.agreementAcceptedAt,
  agreementAcceptedByName: tripAgents.agreementAcceptedByName,
  assignedByName: tripAgents.assignedByName,
  endedAt: tripAgents.endedAt,
  endedByName: tripAgents.endedByName,
  endedReason: tripAgents.endedReason,
  createdAt: tripAgents.createdAt,
  businessName: agents.businessName,
  contactName: agents.contactName,
  agentPhone: agents.phone,
  agentStatus: agents.status,
  tripTitle: trips.title,
  tripDestination: trips.destination,
  tripStatus: trips.status,
};

async function findTrip(db, slug) {
  const [trip] = await db
    .select({ slug: trips.slug, title: trips.title, kind: trips.kind, status: trips.status })
    .from(trips)
    .where(eq(trips.slug, String(slug ?? "")))
    .limit(1);
  return trip ?? null;
}

const AssignSchema = z.object({
  tripSlug: z.string().trim().min(1, "Pick a trip."),
  agentId: z.string().trim().min(1, "Pick an agent."),
  role: z.enum(["main", "backup"]).default("main"),
  commissionBps: z.number().int().nullable().optional(),
  commissionFixed: z.number().int().nullable().optional(),
  startsOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
  endsOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
  note: optionalText(500),
});

/** Postgres's unique-index refusal, as a sentence. */
function explainConflict(error, role) {
  const text = `${error?.message ?? ""} ${error?.cause?.message ?? ""}`;
  if (text.includes("trip_agents_one_live_per_role")) {
    return new PartnerError(
      role === "main"
        ? "This trip already has a main agent. Use Move to hand it over."
        : "This trip already has a backup agent. End that one first.",
      409
    );
  }
  if (text.includes("trip_agents_one_live_seat_per_agent")) {
    return new PartnerError("That agent is already on this trip. The backup has to be a different agent.", 409);
  }
  return error;
}

export async function assignAgent(input, { by } = {}) {
  const parsed = AssignSchema.safeParse(input);
  if (!parsed.success) throw new PartnerError(parsed.error.issues[0].message);
  const data = parsed.data;
  if (data.startsOn && data.endsOn && data.endsOn < data.startsOn) {
    throw new PartnerError("The end date is before the start date.");
  }

  const db = requireDb();
  const trip = await findTrip(db, data.tripSlug);
  if (!trip) throw new PartnerError("That trip doesn't exist.", 404);
  if (trip.kind !== "group") throw new PartnerError("Only fixed-departure trips get a partner agent.");
  if (trip.status === "archived") throw new PartnerError("That trip is archived.");

  const agent = await getAgent(data.agentId);
  if (!agent) throw new PartnerError("No such partner.", 404);
  if (agent.status !== "approved") {
    throw new PartnerError("Only an approved partner can be given a trip. Check their papers first.", 409);
  }
  const rate = checkCommission(data.commissionBps ?? agent.commissionBps);
  const fixed = fixedFee(data.commissionFixed);

  try {
    return await db.transaction(async (tx) => {
      const [row] = await tx
        .insert(tripAgents)
        .values({
          tripSlug: trip.slug,
          agentId: agent.id,
          role: data.role,
          commissionBps: rate,
          commissionFixed: fixed,
          startsOn: data.startsOn ?? null,
          endsOn: data.endsOn ?? null,
          note: data.note ?? null,
          agreementVersion: AGREEMENT_VERSION,
          assignedByName: by ?? null,
        })
        .returning();
      await logActivity(tx, agent.id, `assigned.${data.role}`, { actorName: by, tripSlug: trip.slug, note: formatCommission({ commissionBps: rate, commissionFixed: fixed }) });
      return row;
    });
  } catch (error) {
    throw explainConflict(error, data.role);
  }
}

export async function endAssignment(id, { by, reason }) {
  if (!String(reason ?? "").trim()) throw new PartnerError("Say why the assignment ends.");
  const db = requireDb();
  return db.transaction(async (tx) => {
    const [row] = await tx
      .update(tripAgents)
      .set({
        status: "ended",
        endedAt: new Date(),
        endedByName: by ?? null,
        endedReason: String(reason).trim().slice(0, 500),
        updatedAt: new Date(),
      })
      .where(and(eq(tripAgents.id, id), isNull(tripAgents.endedAt)))
      .returning();
    if (!row) throw new PartnerError("That assignment has already ended.", 409);
    await logActivity(tx, row.agentId, `ended.${row.role}`, { actorName: by, tripSlug: row.tripSlug, note: reason });
    return row;
  });
}

/**
 * Hand a trip's main (or backup) role to another agent in one step, so the
 * trip is never without its agent in between. If the new agent was the
 * backup, the backup seat is freed in the same transaction.
 */
export async function moveTrip({ tripSlug, role = "main", toAgentId, reason, commissionBps = null, commissionFixed = null }, { by } = {}) {
  if (!String(reason ?? "").trim()) throw new PartnerError("Say why the trip is moving.");
  const db = requireDb();
  const agent = await getAgent(toAgentId);
  if (!agent || agent.status !== "approved") throw new PartnerError("Pick an approved partner to move it to.", 409);
  const rate = checkCommission(commissionBps ?? agent.commissionBps);
  const fixed = fixedFee(commissionFixed);

  try {
    return await db.transaction(async (tx) => {
      const live = await tx
        .select()
        .from(tripAgents)
        .where(and(eq(tripAgents.tripSlug, tripSlug), isNull(tripAgents.endedAt)));
      const current = live.find((a) => a.role === role);
      if (current?.agentId === toAgentId) throw new PartnerError("The trip is already with that agent.", 409);

      const toEnd = live.filter((a) => a.id === current?.id || a.agentId === toAgentId);
      for (const row of toEnd) {
        await tx
          .update(tripAgents)
          .set({
            status: "ended",
            endedAt: new Date(),
            endedByName: by ?? null,
            endedReason: row.agentId === toAgentId ? `Became ${role} agent` : String(reason).trim().slice(0, 500),
            updatedAt: new Date(),
          })
          .where(eq(tripAgents.id, row.id));
        await logActivity(tx, row.agentId, `ended.${row.role}`, { actorName: by, tripSlug, note: reason });
      }

      const trip = await findTrip(tx, tripSlug);
      if (!trip) throw new PartnerError("That trip doesn't exist.", 404);
      const [row] = await tx
        .insert(tripAgents)
        .values({
          tripSlug,
          agentId: toAgentId,
          role,
          commissionBps: rate,
          commissionFixed: fixed,
          agreementVersion: AGREEMENT_VERSION,
          assignedByName: by ?? null,
          note: `Moved: ${String(reason).trim().slice(0, 400)}`,
        })
        .returning();
      await logActivity(tx, toAgentId, `assigned.${role}`, { actorName: by, tripSlug, note: `moved, ${formatCommission({ commissionBps: rate, commissionFixed: fixed })}` });
      return row;
    });
  } catch (error) {
    throw explainConflict(error, role);
  }
}

/**
 * The agent accepts the trip agreement; the assignment goes live.
 * @param {string} assignmentId
 * @param {string} agentId
 * @param {{ name: string, ip?: string | null }} acceptance
 */
export async function acceptAgreement(assignmentId, agentId, { name, ip = null }) {
  const signer = String(name ?? "").trim();
  if (signer.length < 2) throw new PartnerError("Type your full name to accept.");
  const db = requireDb();
  const agent = await getAgent(agentId);
  if (!agent || agent.status !== "approved") {
    throw new PartnerError("Your account needs to be approved before you can accept a trip.", 403);
  }
  return db.transaction(async (tx) => {
    const [row] = await tx
      .update(tripAgents)
      .set({
        status: "active",
        agreementAcceptedAt: new Date(),
        agreementAcceptedByName: signer.slice(0, 120),
        agreementAcceptedIp: ip ? String(ip).slice(0, 64) : null,
        updatedAt: new Date(),
      })
      .where(and(eq(tripAgents.id, assignmentId), eq(tripAgents.agentId, agentId), eq(tripAgents.status, "pending")))
      .returning();
    if (!row) throw new PartnerError("That trip isn't waiting for your acceptance.", 409);
    await logActivity(tx, agentId, "agreement.accepted", { actorName: signer, tripSlug: row.tripSlug, note: row.agreementVersion });
    return row;
  });
}

export async function assignmentsForTrip(tripSlug) {
  const db = requireDb();
  return db
    .select(assignmentColumns)
    .from(tripAgents)
    .innerJoin(agents, eq(agents.id, tripAgents.agentId))
    .leftJoin(trips, eq(trips.slug, tripAgents.tripSlug))
    .where(eq(tripAgents.tripSlug, tripSlug))
    .orderBy(desc(tripAgents.createdAt));
}

export async function assignmentsForAgent(agentId, { includeEnded = false } = {}) {
  const db = requireDb();
  return db
    .select(assignmentColumns)
    .from(tripAgents)
    .innerJoin(agents, eq(agents.id, tripAgents.agentId))
    .leftJoin(trips, eq(trips.slug, tripAgents.tripSlug))
    .where(and(eq(tripAgents.agentId, agentId), includeEnded ? undefined : isNull(tripAgents.endedAt)))
    .orderBy(desc(tripAgents.createdAt));
}

/**
 * Every fixed-departure trip with its live main and backup agent: the admin's
 * assignment board. Trips without a main agent come first, because those are
 * the ones that cannot be sold under this model.
 */
export async function assignmentBoard() {
  const db = requireDb();
  const tripRows = await db
    .select({ slug: trips.slug, title: trips.title, destination: trips.destination, region: trips.region, status: trips.status })
    .from(trips)
    .where(and(eq(trips.kind, "group"), sql`${trips.status} <> 'archived'`))
    .orderBy(asc(trips.title));
  const live = await db
    .select(assignmentColumns)
    .from(tripAgents)
    .innerJoin(agents, eq(agents.id, tripAgents.agentId))
    .leftJoin(trips, eq(trips.slug, tripAgents.tripSlug))
    .where(isNull(tripAgents.endedAt));

  return tripRows
    .map((trip) => ({
      ...trip,
      main: live.find((a) => a.tripSlug === trip.slug && a.role === "main") ?? null,
      backup: live.find((a) => a.tripSlug === trip.slug && a.role === "backup") ?? null,
    }))
    .sort((a, b) => Number(Boolean(a.main)) - Number(Boolean(b.main)));
}
