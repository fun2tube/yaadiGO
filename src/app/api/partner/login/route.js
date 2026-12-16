import { signInAgent, PartnerError } from "@/lib/partners/agents";
import { clientIp, createBrake, readJson, respond } from "@/lib/partners/http";
import { partnerSignInConfigured, startPartnerSession } from "@/lib/partners/session";

export const dynamic = "force-dynamic";

const brake = createBrake({ max: 8, windowMs: 15 * 60 * 1000 });

const MESSAGES = {
  credentials: { status: 401, message: "That email and password don't match." },
  removed: { status: 403, message: "This partner account is closed. Talk to the YaadiGo team." },
};

export async function POST(request) {
  return respond(async () => {
    if (!partnerSignInConfigured()) throw new PartnerError("Partner sign-in isn't switched on yet.", 503);
    const body = await readJson(request);
    const key = `${clientIp(request) ?? "unknown"}:${String(body.email ?? "").toLowerCase()}`;
    if (brake.blocked(key)) throw new PartnerError("Too many tries. Wait 15 minutes and try again.", 429);

    const result = await signInAgent(body.email, body.password);
    if (result.error) {
      brake.hit(key);
      const { status, message } = MESSAGES[result.error];
      throw new PartnerError(message, status);
    }
    await startPartnerSession(result.agent.id);
    return { ok: true };
  });
}
