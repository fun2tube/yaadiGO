import { revalidatePath } from "next/cache";
import { audit } from "@/lib/cms/audit";
import { authorise } from "@/lib/cms/auth";
import { saveTrainingLinks, TrainingError } from "@/lib/training";

export const dynamic = "force-dynamic";

/** Save the YouTube links for the training videos. Admins and team managers only. */
export async function PUT(request) {
  const { user, denied } = await authorise("team.write");
  if (denied) return denied;
  const body = await request.json().catch(() => null);
  try {
    const links = await saveTrainingLinks(body?.links, { by: user.id });
    await audit({ action: "training.links", actor: user, target: { type: "training", id: "links" }, detail: { count: Object.keys(links).length }, request });
    revalidatePath("/admin/training");
    revalidatePath("/partner/training");
    return Response.json({ links });
  } catch (error) {
    if (error instanceof TrainingError) return Response.json({ message: error.message }, { status: 400 });
    throw error;
  }
}
