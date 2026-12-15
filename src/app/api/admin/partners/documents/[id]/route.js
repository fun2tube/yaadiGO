import { z } from "zod";
import { authorise } from "@/lib/cms/auth";
import { getDocumentFile, PartnerError, reviewDocument } from "@/lib/partners/agents";
import { documentResponse } from "@/lib/partners/files";
import { readJson, respond } from "@/lib/partners/http";

export const dynamic = "force-dynamic";

export async function GET(_request, { params }) {
  const { id } = await params;
  return respond(async () => {
    const { denied } = await authorise("partners.read");
    if (denied) return denied;
    const doc = await getDocumentFile(id);
    if (!doc) return Response.json({ message: "Not found." }, { status: 404 });
    return documentResponse(doc);
  });
}

const Review = z.object({
  status: z.enum(["verified", "rejected"]),
  note: z.string().max(500).nullable().optional(),
});

export async function POST(request, { params }) {
  const { id } = await params;
  return respond(async () => {
    const { user, denied } = await authorise("partners.write");
    if (denied) return denied;
    const parsed = Review.safeParse(await readJson(request));
    if (!parsed.success) throw new PartnerError("Verify it or reject it.");
    const document = await reviewDocument(id, { ...parsed.data, by: user.name ?? user.email });
    return { document };
  });
}
