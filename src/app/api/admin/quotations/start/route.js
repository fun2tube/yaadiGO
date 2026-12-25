import { authorise } from "@/lib/cms/auth";
import { findForQuote, whoIs } from "@/lib/crm/quote-start";

export const dynamic = "force-dynamic";

/** The New quotation screen: `q` searches people, `phone`/`email` asks whose it is. */
export async function GET(request) {
  const { user, denied } = await authorise("quotations.write");
  if (denied) return denied;

  const params = new URL(request.url).searchParams;
  if (params.has("phone") || params.has("email")) {
    return Response.json({ match: await whoIs(user, { phone: params.get("phone"), email: params.get("email") }) });
  }
  return Response.json(await findForQuote(user, params.get("q") ?? ""));
}
