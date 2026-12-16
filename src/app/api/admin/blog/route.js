import { audit } from "@/lib/cms/audit";
import { authorise } from "@/lib/cms/auth";
import { PostError, savePost } from "@/lib/blog";

export const dynamic = "force-dynamic";

/** Save a blog post (new, or an existing one under `previousSlug`). */
export async function PUT(request) {
  const { user, denied } = await authorise("content.write");
  if (denied) return denied;
  const body = await request.json().catch(() => null);
  if (!body || typeof body !== "object") return Response.json({ message: "Nothing to save." }, { status: 400 });
  try {
    const post = await savePost(body, { by: user.name ?? user.email, previousSlug: body.previousSlug || null });
    await audit({ action: "blog.save", actor: user, target: { type: "post", id: post.slug }, detail: { status: post.status, title: post.title }, request });
    return Response.json({ post });
  } catch (error) {
    if (error instanceof PostError) return Response.json({ message: error.message }, { status: error.status });
    throw error;
  }
}
