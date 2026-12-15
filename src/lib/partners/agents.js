import "server-only";

import { and, asc, desc, eq, inArray, isNull, sql } from "drizzle-orm";
import { z } from "zod";

import { requireDb } from "@/db";
import { agentActivity, agentDocuments, agents, tripAgents, trips } from "@/db/schema";
import { hashPassword, passwordProblem, verifyPassword } from "@/lib/cms/users";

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

export class PartnerError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.name = "PartnerError";
    this.status = status;
  }
}

export const AGENT_STATUSES = [
  { value: "applied", label: "Applied", tone: "warn" },
  { value: "approved", label: "Approved", tone: "good" },
  { value: "suspended", label: "Suspended", tone: "danger" },
  { value: "removed", label: "Removed", tone: "muted" },
];

/** 15% for the pilot season, 18% standard, 20% with paid promotion (plan, "My calls"). */
export const COMMISSION_PRESETS = [
  { bps: 1500, label: "15% pilot" },
  { bps: 1800, label: "18% standard" },
  { bps: 2000, label: "20% with paid promotion" },
];
export const MIN_COMMISSION_BPS = 1500;
export const MAX_COMMISSION_BPS = 2000;

/**
 * The papers. Numbers are never typed into a field and stored: the file is
 * the record, checked by a person. Aadhaar is only ever the masked copy.
 */
export const KYC_KINDS = [
  { value: "pan", label: "PAN card", hint: "Business PAN, or the owner's for a proprietorship", required: true },
  {
    value: "registration",
    label: "Business registration",
    hint: "Udyam, shop licence, partnership deed or company certificate",
    required: true,
  },
  { value: "bank", label: "Bank proof", hint: "Cancelled cheque or a bank letter in the business name", required: true },
  {
    value: "address",
    label: "Office address proof",
    hint: "Utility bill or rent agreement. Aadhaar only as the masked copy",
    required: true,
  },
  { value: "gst", label: "GST certificate", hint: "If you are registered", required: false },
  { value: "tourism", label: "Tourism registration", hint: "State tourism or Ministry of Tourism, if you have it", required: false },
  { value: "other", label: "Anything else", hint: "Insurance, awards, permits", required: false },
];
export const REQUIRED_KYC = KYC_KINDS.filter((k) => k.required).map((k) => k.value);
const KYC_VALUES = KYC_KINDS.map((k) => k.value);

export const MAX_FILE_BYTES = 5 * 1024 * 1024;
const MAX_DOCUMENTS = 25;
const ALLOWED_MIME = {
  "application/pdf": (b) => b.subarray(0, 5).toString("latin1") === "%PDF-",
  "image/jpeg": (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff,
  "image/png": (b) => b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])),
  "image/webp": (b) => b.subarray(0, 4).toString("latin1") === "RIFF" && b.subarray(8, 12).toString("latin1") === "WEBP",
};

/**
 * The trip agreement the agent accepts in their dashboard. A short plain
 * summary of the phase 1 terms, versioned so an acceptance always points at
 * the words that were on screen. A lawyer reviews the full text before the
 * first live trip; bump the version when it changes.
 */
export const AGREEMENT_VERSION = "2026-12-draft-1";

export function agreementTerms({ tripTitle, role, commissionBps }) {
  const pct = formatPercent(commissionBps);
  const terms = [
    `YaadiGo lists and sells "${tripTitle}" under the YaadiGo name. You run the trip on the ground.`,
    `YaadiGo's commission is ${pct} of the trip price for every seat sold through YaadiGo.`,
    "Every place you give to YaadiGo is honoured. A confirmed traveller is never moved or dropped for a direct booking.",
    "YaadiGo collects the booking amount and the balance. The balance reaches you before departure; the booking amount, less commission and any refunds, is paid after the trip is completed and the complaint window closes.",
    "If you cancel a departure, every traveller gets a full refund or a new date, and the penalty in the full agreement applies.",
    "Prices, sharing types and cancellation policy are set by you from YaadiGo's templates and go live after YaadiGo approves them.",
    "Traveller contact details are used only to run this trip.",
  ];
  if (role === "backup") {
    terms.unshift("You are the backup agent: you step in and run the trip if the main agent cannot.");
  }
  return terms;
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

export function formatPercent(bps) {
  const pct = Number(bps) / 100;
  return `${Number.isInteger(pct) ? pct : pct.toFixed(1)}%`;
}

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

async function log(db, agentId, type, { actorName = null, tripSlug = null, note = null } = {}) {
  await db.insert(agentActivity).values({ agentId, type, actorName, tripSlug, note });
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
  password: z.string(),
});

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
        passwordHash,
      })
      .returning();
    await log(tx, agent.id, "applied", { actorName: data.contactName });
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

/**
 * Where the papers stand, per required kind: the best paper wins (verified
 * over pending over rejected), so a re-upload after a rejection shows as
 * waiting rather than still rejected.
 */
export function kycProgress(docs) {
  const rank = { verified: 3, pending: 2, rejected: 1 };
  const byKind = Object.fromEntries(
    KYC_KINDS.map((k) => {
      const best = docs
        .filter((d) => d.kind === k.value)
        .sort((a, b) => (rank[b.status] ?? 0) - (rank[a.status] ?? 0))[0];
      return [k.value, best?.status ?? "missing"];
    })
  );
  const required = REQUIRED_KYC.map((kind) => byKind[kind]);
  return {
    byKind,
    verified: required.filter((s) => s === "verified").length,
    uploaded: required.filter((s) => s !== "missing").length,
    required: REQUIRED_KYC.length,
    complete: required.every((s) => s === "verified"),
    waiting: docs.filter((d) => d.status === "pending").length,
  };
}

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

  const safeName = String(fileName ?? "document").replace(/[^\w.\- ]+/g, "_").slice(0, 120) || "document";
  return db.transaction(async (tx) => {
    const [doc] = await tx
      .insert(agentDocuments)
      .values({ agentId, kind, fileName: safeName, mime, sizeBytes: buffer.length, data: buffer, expiresOn })
      .returning(docColumns);
    await log(tx, agentId, "document.uploaded", { actorName: agent.contactName, note: kind });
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
    await log(tx, doc.agentId, `document.${status}`, { actorName: by, note: [doc.kind, note].filter(Boolean).join(": ") });
    return doc;
  });
}

// ---------------------------------------------------------------------------
// Approval and standing
// ---------------------------------------------------------------------------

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
    await log(tx, id, agent.status === "suspended" ? "reinstated" : "approved", {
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
    await log(tx, id, "suspended", { actorName: by, note: reason });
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
    await log(tx, id, "removed", { actorName: by, note: reason });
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
    await log(tx, id, "commission.changed", { actorName: by, note: formatPercent(rate) });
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

  try {
    return await db.transaction(async (tx) => {
      const [row] = await tx
        .insert(tripAgents)
        .values({
          tripSlug: trip.slug,
          agentId: agent.id,
          role: data.role,
          commissionBps: rate,
          startsOn: data.startsOn ?? null,
          endsOn: data.endsOn ?? null,
          note: data.note ?? null,
          agreementVersion: AGREEMENT_VERSION,
          assignedByName: by ?? null,
        })
        .returning();
      await log(tx, agent.id, `assigned.${data.role}`, { actorName: by, tripSlug: trip.slug, note: formatPercent(rate) });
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
    await log(tx, row.agentId, `ended.${row.role}`, { actorName: by, tripSlug: row.tripSlug, note: reason });
    return row;
  });
}

/**
 * Hand a trip's main (or backup) role to another agent in one step, so the
 * trip is never without its agent in between. If the new agent was the
 * backup, the backup seat is freed in the same transaction.
 */
export async function moveTrip({ tripSlug, role = "main", toAgentId, reason, commissionBps = null }, { by } = {}) {
  if (!String(reason ?? "").trim()) throw new PartnerError("Say why the trip is moving.");
  const db = requireDb();
  const agent = await getAgent(toAgentId);
  if (!agent || agent.status !== "approved") throw new PartnerError("Pick an approved partner to move it to.", 409);
  const rate = checkCommission(commissionBps ?? agent.commissionBps);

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
        await log(tx, row.agentId, `ended.${row.role}`, { actorName: by, tripSlug, note: reason });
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
          agreementVersion: AGREEMENT_VERSION,
          assignedByName: by ?? null,
          note: `Moved: ${String(reason).trim().slice(0, 400)}`,
        })
        .returning();
      await log(tx, toAgentId, `assigned.${role}`, { actorName: by, tripSlug, note: `moved, ${formatPercent(rate)}` });
      return row;
    });
  } catch (error) {
    throw explainConflict(error, role);
  }
}

/** The agent accepts the trip agreement; the assignment goes live. */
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
    await log(tx, agentId, "agreement.accepted", { actorName: signer, tripSlug: row.tripSlug, note: row.agreementVersion });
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
