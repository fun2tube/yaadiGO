import { authorise } from "@/lib/cms/auth";
import { searchAdmin } from "@/lib/admin/search";

export const dynamic = "force-dynamic";

export async function GET(request) {
  const { user, denied } = await authorise(null);
  if (denied) return denied;
  const q = new URL(request.url).searchParams.get("q") ?? "";
  return Response.json({ results: await searchAdmin(user, q) });
}
