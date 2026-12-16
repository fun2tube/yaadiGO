import { describe, it, expect, beforeAll, beforeEach, afterAll } from "vitest";
import crypto from "node:crypto";
import { createTestDb } from "./test-db";
import { totpForStep, stepAt, base32Decode } from "../lib/cms/totp-shared";
import { unseal, secretsKey } from "../lib/partners/techyaadi-shared";

/**
 * Two-step sign-in and the audit log, against real Postgres.
 */

let ctx: Awaited<ReturnType<typeof createTestDb>>;
let mfa: typeof import("../lib/cms/mfa");
let auditLib: typeof import("../lib/cms/audit");

async function liveSecret(id: string) {
  const row = await ctx.client.query<{ mfa_secret_enc: string | null; mfa_pending_enc: string | null }>(
    `select mfa_secret_enc, mfa_pending_enc from users where id = $1`, [id]);
  const sealed = row.rows[0].mfa_secret_enc ?? row.rows[0].mfa_pending_enc;
  return base32Decode(unseal(sealed!, secretsKey()!));
}

beforeAll(async () => {
  ctx = await createTestDb();
  process.env.DATABASE_URL = "pglite://test";
  process.env.YAADIGO_SECRETS_KEY = crypto.randomBytes(32).toString("base64");
  (globalThis as { __yaadigoDb?: unknown }).__yaadigoDb = ctx.db;
  mfa = await import("../lib/cms/mfa");
  auditLib = await import("../lib/cms/audit");
}, 60000);

beforeEach(async () => {
  await ctx.reset();
  await ctx.client.query(`insert into users (id, email, name, role, status) values ('u1', 'priya@example.com', 'Priya', 'admin', 'active')`);
});

afterAll(async () => {
  await ctx.close();
});

describe("two-step sign-in", () => {
  it("sets up, signs in with a code once, then with a recovery code once", async () => {
    const started = await mfa.startMfaSetup("u1");
    expect(started.uri).toContain("otpauth://totp/");
    expect(await mfa.mfaEnabledFor("u1")).toBe(false);

    const secret = await liveSecret("u1");
    const now = stepAt(Date.now());
    const confirmed = await mfa.confirmMfaSetup("u1", totpForStep(secret, now));
    expect(confirmed.recoveryCodes).toHaveLength(8);
    expect(await mfa.mfaEnabledFor("u1")).toBe(true);

    // The code used to confirm can't be replayed; the next step's code works once.
    expect((await mfa.checkMfa("u1", totpForStep(secret, now))).ok).toBeUndefined();
    expect((await mfa.checkMfa("u1", totpForStep(secret, now + 1))).ok).toBe(true);
    expect((await mfa.checkMfa("u1", totpForStep(secret, now + 1))).ok).toBeUndefined();

    const code = confirmed.recoveryCodes![0];
    const used = await mfa.checkMfa("u1", code.toUpperCase());
    expect(used).toMatchObject({ ok: true, usedRecovery: true, recoveryLeft: 7 });
    expect((await mfa.checkMfa("u1", code)).ok).toBeUndefined();

    const stored = await ctx.client.query(`select mfa_secret_enc, mfa_recovery from users where id = 'u1'`);
    expect(JSON.stringify(stored.rows[0])).not.toContain(code);

    await mfa.clearMfa("u1");
    expect(await mfa.mfaEnabledFor("u1")).toBe(false);
  });

  it("refuses a wrong code at setup and keeps the account usable", async () => {
    await mfa.startMfaSetup("u1");
    expect((await mfa.confirmMfaSetup("u1", "000000")).error).toBeTruthy();
    expect(await mfa.mfaEnabledFor("u1")).toBe(false);
  });
});

describe("audit log", () => {
  it("records entries newest first and refuses changes", async () => {
    const actor = { id: "u1", name: "Priya" };
    await auditLib.audit({ action: "signin.ok", actor, detail: { method: "password" } });
    await auditLib.audit({ action: "mfa.on", actor, target: { type: "user", id: "u1" } });
    const rows = await auditLib.listAudit();
    expect(rows.map((r) => r.action)).toEqual(["mfa.on", "signin.ok"]);
    expect(rows[0]).toMatchObject({ actorName: "Priya", targetType: "user", targetId: "u1" });
    expect((await auditLib.listAudit({ action: "signin.ok" }))).toHaveLength(1);

    await expect(ctx.client.query(`update audit_log set action = 'x'`)).rejects.toThrow(/only be added/);
    await expect(ctx.client.query(`delete from audit_log`)).rejects.toThrow(/only be added/);
  });
});
