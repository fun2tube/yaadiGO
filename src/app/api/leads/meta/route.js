import { captureLead } from "@/lib/crm/leads";
import { enquiryFromMetaLead, fetchMetaLead, leadgenIds, metaSignatureOk } from "@/lib/crm/meta-leads";

export const dynamic = "force-dynamic";

/**
 * Meta lead ads webhook (lib/crm/meta-leads.js). GET is Meta's one-time
 * check when the webhook is set up; POST carries new lead ids. Nothing is
 * accepted until META_APP_SECRET and META_LEADS_VERIFY_TOKEN are set.
 */
export async function GET(request) {
  const p = new URL(request.url).searchParams;
  const token = process.env.META_LEADS_VERIFY_TOKEN;
  if (token && p.get("hub.mode") === "subscribe" && p.get("hub.verify_token") === token) {
    return new Response(p.get("hub.challenge") ?? "", { status: 200 });
  }
  return new Response("Forbidden", { status: 403 });
}

export async function POST(request) {
  const secret = process.env.META_APP_SECRET;
  if (!secret) return new Response("Meta lead ads are not set up", { status: 503 });
  const raw = await request.text();
  if (!metaSignatureOk(raw, request.headers.get("x-hub-signature-256"), secret)) {
    return new Response("Bad signature", { status: 401 });
  }
  let payload;
  try {
    payload = JSON.parse(raw);
  } catch {
    return new Response("Bad JSON", { status: 400 });
  }

  const token = process.env.META_PAGE_TOKEN;
  for (const { leadgenId } of leadgenIds(payload)) {
    if (!token) {
      console.warn("[meta-leads] lead", leadgenId, "not read: META_PAGE_TOKEN is not set");
      continue;
    }
    try {
      const lead = await fetchMetaLead(leadgenId, token);
      await captureLead({ ...enquiryFromMetaLead(lead), visitId: null });
    } catch (error) {
      console.error("[meta-leads] lead not saved", leadgenId, error?.message ?? error);
    }
  }
  // Meta resends anything that is not a 200, so a lead that failed above is
  // logged rather than retried forever.
  return new Response("ok", { status: 200 });
}
