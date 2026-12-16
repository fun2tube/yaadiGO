import { getDocumentFile, removeOwnDocument } from "@/lib/partners/agents";
import { respond } from "@/lib/partners/http";
import { authorisePartner } from "@/lib/partners/session";
import { documentResponse } from "@/lib/partners/files";

export const dynamic = "force-dynamic";

export async function GET(_request, { params }) {
  const { id } = await params;
  return respond(async () => {
    const { agent, denied } = await authorisePartner();
    if (denied) return denied;
    const doc = await getDocumentFile(id, { agentId: agent.id });
    if (!doc) return Response.json({ message: "Not found." }, { status: 404 });
    return documentResponse(doc);
  });
}

export async function DELETE(_request, { params }) {
  const { id } = await params;
  return respond(async () => {
    const { agent, denied } = await authorisePartner();
    if (denied) return denied;
    await removeOwnDocument(agent.id, id);
    return { ok: true };
  });
}
