import sharp from "sharp";
import { describe, it, expect, beforeAll, beforeEach, afterAll } from "vitest";
import { createTestDb } from "./test-db";

/**
 * Partner agents and trip assignment against real Postgres: applying, the
 * papers check, approval, one main and one backup per trip, moving a trip in
 * one step, and the agreement that makes an assignment live.
 */

let ctx: Awaited<ReturnType<typeof createTestDb>>;
let p: typeof import("../lib/partners/agents");

beforeAll(async () => {
  ctx = await createTestDb();
  process.env.DATABASE_URL = "pglite://test";
  (globalThis as { __yaadigoDb?: unknown }).__yaadigoDb = ctx.db;
  p = await import("../lib/partners/agents");
}, 60000);

beforeEach(async () => {
  await ctx.reset();
  await ctx.client.query(
    `insert into trips (id, slug, kind, status, live) values
      ('t1', 'chopta-tungnath', 'group', 'published', $1::jsonb),
      ('t2', 'kerala-backwaters', 'customized', 'published', $2::jsonb),
      ('t3', 'spiti-winter', 'group', 'archived', $3::jsonb)`,
    [
      JSON.stringify({ title: "Chopta Tungnath trek", destination: "Uttarakhand", duration: "3N / 4D" }),
      JSON.stringify({ title: "Kerala backwaters", destination: "Kerala" }),
      JSON.stringify({ title: "Spiti in winter", destination: "Spiti" }),
    ]
  );
});

afterAll(async () => {
  await ctx.close();
});

const PDF = Buffer.from("%PDF-1.4\n% test paper\n");

let n = 0;
async function apply(over: Record<string, unknown> = {}) {
  n += 1;
  return p.applyAsAgent({
    businessName: `Himalayan Trails ${n}`,
    contactName: "Ravi Negi",
    email: `ravi${n}@example.com`,
    phone: "98765 43210",
    city: "Dehradun",
    regions: ["Uttarakhand", "Uttarakhand", "Himachal"],
    password: "trekking2026",
    ...over,
  });
}

async function approved(over: Record<string, unknown> = {}) {
  const agent = await apply(over);
  for (const kind of p.REQUIRED_KYC) {
    const doc = await p.addDocument(agent.id, { kind, fileName: `${kind}.pdf`, mime: "application/pdf", bytes: PDF });
    await p.reviewDocument(doc.id, { status: "verified", by: "Pankaj" });
  }
  return p.approveAgent(agent.id, { by: "Pankaj" });
}

describe("applying", () => {
  it("stores a GSTIN tidied up, or the agent's word that they are under the threshold", async () => {
    const registered = await apply({ gstin: "27aapfu0939f1zv" });
    expect(registered).toMatchObject({ gstin: "27AAPFU0939F1ZV", gstStatus: "registered" });

    const small = await apply({ gstBelowThreshold: true });
    expect(small).toMatchObject({ gstin: null, gstStatus: "below_threshold" });

    const later = await apply();
    expect(later).toMatchObject({ gstin: null, gstStatus: "unknown" });
  });

  it("refuses a mistyped GSTIN and one already on another account", async () => {
    await expect(apply({ gstin: "27AAPFU0939F1ZW" })).rejects.toThrow(/mistyped/);
    await apply({ gstin: "29AAACI1195H1ZI" });
    await expect(apply({ gstin: "29AAACI1195H1ZI" })).rejects.toThrow(/already on a partner account/);
  });

  it("keeps the GST columns in step at the database too", async () => {
    const agent = await apply();
    await expect(
      ctx.client.query("update agents set gst_status = 'registered' where id = $1", [agent.id])
    ).rejects.toThrow();
  });

  it("creates an applied partner with a hashed password and no duplicate regions", async () => {
    const agent = await apply();
    expect(agent.status).toBe("applied");
    expect(agent.regions).toEqual(["Uttarakhand", "Himachal"]);
    expect(agent).not.toHaveProperty("passwordHash");
    const { rows } = await ctx.client.query<{ password_hash: string }>("select password_hash from agents");
    expect(rows[0].password_hash.startsWith("scrypt$")).toBe(true);
  });

  it("refuses the same email twice, whatever the case", async () => {
    await apply({ email: "Same@Example.com" });
    await expect(apply({ email: "same@example.com" })).rejects.toThrow(/already a partner account/);
  });

  it("refuses a weak password and a short phone", async () => {
    await expect(apply({ password: "short" })).rejects.toThrow(/at least 10/);
    await expect(apply({ phone: "12345" })).rejects.toThrow(/10-digit/);
  });

  it("signs in with the right password only, and keeps removed partners out", async () => {
    const agent = await apply({ email: "login@example.com" });
    expect((await p.signInAgent("LOGIN@example.com", "trekking2026")).agent?.id).toBe(agent.id);
    expect((await p.signInAgent("login@example.com", "wrong-pass-1")).error).toBe("credentials");
    expect((await p.signInAgent("nobody@example.com", "trekking2026")).error).toBe("credentials");
    await p.removeAgent(agent.id, { by: "Pankaj", reason: "test" });
    expect((await p.signInAgent("login@example.com", "trekking2026")).error).toBe("removed");
  });
});

describe("papers", () => {
  it("stores the file privately and lists it without the bytes", async () => {
    const agent = await apply();
    const photo = await sharp({ create: { width: 3000, height: 2000, channels: 3, background: "#e8e2d0" } }).png().toBuffer();
    await p.addDocument(agent.id, { kind: "pan", fileName: "pan card.png", mime: "image/png", bytes: photo });
    const list = await p.listDocuments(agent.id);
    expect(list).toHaveLength(1);
    expect(list[0]).not.toHaveProperty("data");
    expect(list[0]).toMatchObject({ fileName: "pan card.webp", mime: "image/webp" });
    // A photo of a paper is stored shrunk: 2000 px long edge, WebP.
    const file = await p.getDocumentFile(list[0].id, { agentId: agent.id });
    const meta = await sharp(Buffer.from(file!.data)).metadata();
    expect(meta).toMatchObject({ format: "webp", width: 2000, height: 1333 });
  });

  it("never hands one partner's paper to another", async () => {
    const a = await apply();
    const b = await apply();
    const doc = await p.addDocument(a.id, { kind: "pan", fileName: "x.pdf", mime: "application/pdf", bytes: PDF });
    expect(await p.getDocumentFile(doc.id, { agentId: b.id })).toBeNull();
  });

  it("checks the bytes, not just the claimed type", async () => {
    const agent = await apply();
    await expect(
      p.addDocument(agent.id, { kind: "pan", fileName: "x.pdf", mime: "application/pdf", bytes: Buffer.from("<html>") })
    ).rejects.toThrow(/isn't what its name says/);
    await expect(
      p.addDocument(agent.id, { kind: "pan", fileName: "x.exe", mime: "application/x-msdownload", bytes: PDF })
    ).rejects.toThrow(/PDF, JPG/);
    await expect(
      p.addDocument(agent.id, { kind: "pan", fileName: "x.pdf", mime: "application/pdf", bytes: Buffer.alloc(6 * 1024 * 1024, 0x25) })
    ).rejects.toThrow(/5 MB/);
  });

  it("needs a reason to reject, and a re-upload shows as waiting", async () => {
    const agent = await apply();
    const doc = await p.addDocument(agent.id, { kind: "bank", fileName: "c.pdf", mime: "application/pdf", bytes: PDF });
    await expect(p.reviewDocument(doc.id, { status: "rejected", by: "Pankaj" })).rejects.toThrow(/Say why/);
    await p.reviewDocument(doc.id, { status: "rejected", note: "Name not visible", by: "Pankaj" });
    expect(p.kycProgress(await p.listDocuments(agent.id)).byKind.bank).toBe("rejected");
    await p.addDocument(agent.id, { kind: "bank", fileName: "c2.pdf", mime: "application/pdf", bytes: PDF });
    expect(p.kycProgress(await p.listDocuments(agent.id)).byKind.bank).toBe("pending");
  });

  it("lets a partner withdraw only an unchecked paper", async () => {
    const agent = await apply();
    const doc = await p.addDocument(agent.id, { kind: "pan", fileName: "x.pdf", mime: "application/pdf", bytes: PDF });
    await p.reviewDocument(doc.id, { status: "verified", by: "Pankaj" });
    await expect(p.removeOwnDocument(agent.id, doc.id)).rejects.toThrow(/still waiting/);
  });
});

describe("approval", () => {
  it("is refused until every required paper is verified, and names what is missing", async () => {
    const agent = await apply();
    await expect(p.approveAgent(agent.id, { by: "Pankaj" })).rejects.toThrow(/PAN card, Business registration, Bank proof/);
  });

  it("approves with the chosen commission, kept inside 15 to 20%", async () => {
    const agent = await approved();
    expect(agent.status).toBe("approved");
    expect(agent.commissionBps).toBe(1500);
    await expect(p.setAgentCommission(agent.id, { commissionBps: 1200, by: "Pankaj" })).rejects.toThrow(/15% and 20%/);
    expect((await p.setAgentCommission(agent.id, { commissionBps: 1800, by: "Pankaj" })).commissionBps).toBe(1800);
  });

  it("Postgres itself refuses a commission outside the range", async () => {
    const agent = await apply();
    await expect(ctx.client.query("update agents set commission_bps = 2500 where id = $1", [agent.id])).rejects.toThrow();
  });
});

describe("trip assignment", () => {
  it("gives a trip one main and one different backup, pending until the agreement", async () => {
    const main = await approved();
    const backup = await approved();
    const a = await p.assignAgent({ tripSlug: "chopta-tungnath", agentId: main.id, role: "main" }, { by: "Pankaj" });
    const b = await p.assignAgent({ tripSlug: "chopta-tungnath", agentId: backup.id, role: "backup" }, { by: "Pankaj" });
    expect(a.status).toBe("pending");
    expect(b.role).toBe("backup");

    const board = await p.assignmentBoard();
    const row = board.find((t) => t.slug === "chopta-tungnath")!;
    expect(row.main?.businessName).toBe(main.businessName);
    expect(row.backup?.businessName).toBe(backup.businessName);
    expect(board.some((t) => t.slug === "kerala-backwaters")).toBe(false);
    expect(board.some((t) => t.slug === "spiti-winter")).toBe(false);
  });

  it("refuses a second main, the same agent as backup, and unapproved agents", async () => {
    const one = await approved();
    const two = await approved();
    const waiting = await apply();
    await p.assignAgent({ tripSlug: "chopta-tungnath", agentId: one.id, role: "main" });
    await expect(p.assignAgent({ tripSlug: "chopta-tungnath", agentId: two.id, role: "main" })).rejects.toThrow(/Use Move/);
    await expect(p.assignAgent({ tripSlug: "chopta-tungnath", agentId: one.id, role: "backup" })).rejects.toThrow(/different agent/);
    await expect(p.assignAgent({ tripSlug: "chopta-tungnath", agentId: waiting.id, role: "backup" })).rejects.toThrow(/approved partner/);
  });

  it("only fixed-departure, unarchived trips take an agent", async () => {
    const one = await approved();
    await expect(p.assignAgent({ tripSlug: "kerala-backwaters", agentId: one.id })).rejects.toThrow(/fixed-departure/);
    await expect(p.assignAgent({ tripSlug: "spiti-winter", agentId: one.id })).rejects.toThrow(/archived/);
    await expect(p.assignAgent({ tripSlug: "nowhere", agentId: one.id })).rejects.toThrow(/doesn't exist/);
  });

  it("goes live only when the assigned agent accepts with their name", async () => {
    const one = await approved();
    const other = await approved();
    const a = await p.assignAgent({ tripSlug: "chopta-tungnath", agentId: one.id });
    await expect(p.acceptAgreement(a.id, other.id, { name: "Someone Else" })).rejects.toThrow(/isn't waiting/);
    await expect(p.acceptAgreement(a.id, one.id, { name: "" })).rejects.toThrow(/full name/);
    const live = await p.acceptAgreement(a.id, one.id, { name: "Ravi Negi", ip: "1.2.3.4" });
    expect(live.status).toBe("active");
    expect(live.agreementVersion).toBe(p.AGREEMENT_VERSION);
    await expect(p.acceptAgreement(a.id, one.id, { name: "Ravi Negi" })).rejects.toThrow(/isn't waiting/);
  });

  it("Postgres refuses an active assignment with no accepted agreement", async () => {
    const one = await approved();
    const a = await p.assignAgent({ tripSlug: "chopta-tungnath", agentId: one.id });
    await expect(ctx.client.query("update trip_agents set status = 'active' where id = $1", [a.id])).rejects.toThrow();
  });

  it("moves a trip to its backup in one step and keeps the history", async () => {
    const main = await approved();
    const backup = await approved();
    await p.assignAgent({ tripSlug: "chopta-tungnath", agentId: main.id, role: "main" });
    await p.assignAgent({ tripSlug: "chopta-tungnath", agentId: backup.id, role: "backup" });

    const moved = await p.moveTrip(
      { tripSlug: "chopta-tungnath", role: "main", toAgentId: backup.id, reason: "Missed two departures" },
      { by: "Pankaj" }
    );
    expect(moved.agentId).toBe(backup.id);
    expect(moved.status).toBe("pending");

    const history = await p.assignmentsForTrip("chopta-tungnath");
    expect(history).toHaveLength(3);
    const board = (await p.assignmentBoard()).find((t) => t.slug === "chopta-tungnath")!;
    expect(board.main?.agentId).toBe(backup.id);
    expect(board.backup).toBeNull();
    const ended = history.filter((h) => h.status === "ended");
    expect(ended.map((h) => h.endedReason).sort()).toEqual(["Became main agent", "Missed two departures"]);
  });

  it("refuses to remove an agent who still runs a trip", async () => {
    const one = await approved();
    const a = await p.assignAgent({ tripSlug: "chopta-tungnath", agentId: one.id });
    await expect(p.removeAgent(one.id, { by: "Pankaj", reason: "x" })).rejects.toThrow(/Move their trip/);
    await p.endAssignment(a.id, { by: "Pankaj", reason: "Season over" });
    expect((await p.removeAgent(one.id, { by: "Pankaj", reason: "x" })).status).toBe("removed");
  });

  it("writes every step to the partner's activity log", async () => {
    const one = await approved();
    const a = await p.assignAgent({ tripSlug: "chopta-tungnath", agentId: one.id }, { by: "Pankaj" });
    await p.acceptAgreement(a.id, one.id, { name: "Ravi Negi" });
    const types = (await p.agentActivityLog(one.id)).map((e) => e.type);
    expect(types).toContain("applied");
    expect(types).toContain("document.verified");
    expect(types).toContain("approved");
    expect(types).toContain("assigned.main");
    expect(types[0]).toBe("agreement.accepted");
  });
});
