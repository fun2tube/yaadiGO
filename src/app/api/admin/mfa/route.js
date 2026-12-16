import { audit } from "@/lib/cms/audit";
import { z } from "zod";
import { currentUser } from "@/lib/cms/auth";
import { mfaRequired } from "@/lib/cms/totp-shared";
import { startMfaSetup, confirmMfaSetup, checkMfa, clearMfa } from "@/lib/cms/mfa";

export const dynamic = "force-dynamic";

// The signed-in person's own two-step sign-in. Uses currentUser, not
// authorise(), because someone told to set it up must be able to reach this.

const body = z.discriminatedUnion("action", [
  z.object({ action: z.literal("start") }),
  z.object({ action: z.literal("confirm"), code: z.string().min(6).max(12) }),
]);

export async function POST(request) {
  const user = await currentUser();
  if (!user) return Response.json({ message: "Not signed in." }, { status: 401 });
  const parsed = body.safeParse(await request.json().catch(() => ({})));
  if (!parsed.success) return Response.json({ message: "Bad request." }, { status: 400 });

  if (parsed.data.action === "start") {
    if (user.mfaEnabled) return Response.json({ message: "Already on. Turn it off first to move it to a new phone." }, { status: 409 });
    const result = await startMfaSetup(user.id);
    if (result.error) return Response.json({ message: result.error }, { status: 503 });
    return Response.json(result, { headers: { "Cache-Control": "no-store" } });
  }

  const result = await confirmMfaSetup(user.id, parsed.data.code);
  if (result.error) return Response.json({ message: result.error }, { status: 400 });
  await audit({ action: "mfa.on", actor: user, target: { type: "user", id: user.id }, request });
  return Response.json(result, { headers: { "Cache-Control": "no-store" } });
}

export async function DELETE(request) {
  const user = await currentUser();
  if (!user) return Response.json({ message: "Not signed in." }, { status: 401 });
  if (mfaRequired()) {
    return Response.json({ message: "Two-step sign-in is required for every staff account here." }, { status: 403 });
  }
  const { code } = await request.json().catch(() => ({}));
  const check = await checkMfa(user.id, code);
  if (!check.ok) return Response.json({ message: check.error }, { status: 401 });
  await clearMfa(user.id);
  await audit({ action: "mfa.off", actor: user, target: { type: "user", id: user.id }, request });
  return Response.json({ ok: true });
}
