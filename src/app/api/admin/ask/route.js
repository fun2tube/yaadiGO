import { authorise } from "@/lib/cms/auth";
import { loadDesk } from "@/lib/admin/desk-data";
import { answerQuestion } from "@/lib/admin/ask";

export const dynamic = "force-dynamic";

export async function GET(request) {
  const { user, denied } = await authorise(null);
  if (denied) return denied;
  const q = (new URL(request.url).searchParams.get("q") ?? "").slice(0, 200);
  const data = await loadDesk(user);
  return Response.json(answerQuestion(q, data));
}
