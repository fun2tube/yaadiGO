import { audit } from "@/lib/cms/audit";
import { readMfaTicket, endMfaTicket, startSession } from "@/lib/cms/auth";
import { checkMfa } from "@/lib/cms/mfa";
import { getUser } from "@/lib/cms/users";

export const dynamic = "force-dynamic";

// Six digits is a small space, so the code step gets its own brake: five tries
// per account in fifteen minutes. In-memory, per instance, like the password one.
const attempts = new Map();
const WINDOW_MS = 15 * 60 * 1000;
const MAX_ATTEMPTS = 5;

function tooMany(key, now = Date.now()) {
  const recent = (attempts.get(key) ?? []).filter((t) => now - t < WINDOW_MS);
  attempts.set(key, recent);
  return recent.length >= MAX_ATTEMPTS;
}

export async function POST(request) {
  const ticket = await readMfaTicket();
  if (!ticket) {
    return Response.json({ message: "That step timed out. Sign in again." }, { status: 401 });
  }
  if (tooMany(ticket.userId)) {
    return Response.json({ message: "Too many attempts. Wait fifteen minutes." }, { status: 429 });
  }

  const { code } = await request.json().catch(() => ({}));
  const result = await checkMfa(ticket.userId, code);
  if (!result.ok) {
    await audit({ action: "signin.code_failed", target: { type: "user", id: ticket.userId }, request });
    attempts.set(ticket.userId, [...(attempts.get(ticket.userId) ?? []), Date.now()]);
    return Response.json({ message: result.error }, { status: 401 });
  }

  attempts.delete(ticket.userId);
  await endMfaTicket();
  await startSession(ticket.userId);
  const user = await getUser(ticket.userId);
  await audit({ action: result.usedRecovery ? "signin.recovery_used" : "signin.ok", actor: user, detail: { method: "password+code" }, request });
  return Response.json({ ok: true, usedRecovery: Boolean(result.usedRecovery), recoveryLeft: result.recoveryLeft ?? null });
}
