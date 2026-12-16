import { addDocument, PartnerError } from "@/lib/partners/agents";
import { respond } from "@/lib/partners/http";
import { authorisePartner } from "@/lib/partners/session";

export const dynamic = "force-dynamic";

export async function POST(request) {
  return respond(async () => {
    const { agent, denied } = await authorisePartner();
    if (denied) return denied;

    let form;
    try {
      form = await request.formData();
    } catch {
      throw new PartnerError("Choose a file to upload.");
    }
    const file = form.get("file");
    if (!file || typeof file === "string") throw new PartnerError("Choose a file to upload.");

    const expires = String(form.get("expiresOn") ?? "").trim();
    const document = await addDocument(agent.id, {
      kind: String(form.get("kind") ?? ""),
      fileName: file.name,
      mime: file.type,
      bytes: Buffer.from(await file.arrayBuffer()),
      expiresOn: expires || null,
    });
    return { document };
  });
}
