import { applyAsAgent, PartnerError } from "@/lib/partners/agents";
import { clientIp, createBrake, readJson, respond } from "@/lib/partners/http";
import { partnerSignInConfigured, startPartnerSession } from "@/lib/partners/session";

export const dynamic = "force-dynamic";

const brake = createBrake({ max: 5, windowMs: 60 * 60 * 1000 });

export async function POST(request) {
  return respond(async () => {
    if (!partnerSignInConfigured()) throw new PartnerError("Partner sign-up isn't switched on yet.", 503);
    const ip = clientIp(request) ?? "unknown";
    if (brake.blocked(ip)) throw new PartnerError("Too many sign-ups from here. Try again in an hour.", 429);
    brake.hit(ip);

    const agent = await applyAsAgent(await readJson(request));
    await startPartnerSession(agent.id);
    return { ok: true };
  });
}
