import Link from "next/link";
import { redirect } from "next/navigation";
import { currentUser } from "@/lib/cms/auth";
import { userCan } from "@/lib/crm/schema";
import { adminPosts } from "@/lib/blog";
import { categoryLabel } from "@/lib/blog/shared";
import { formatPostDate } from "@/lib/posts";

export const metadata = { title: "Blog" };
export const dynamic = "force-dynamic";

const BADGE = {
  published: "bg-good/15 text-good",
  draft: "bg-paper-dim text-paper-text-muted",
  hidden: "bg-danger/10 text-danger",
};

/** Every post, newest first: write, publish, hide. */
export default async function AdminBlog() {
  const user = await currentUser();
  if (!userCan(user, "content.read") && !userCan(user, "content.write")) redirect("/admin");
  const posts = await adminPosts();
  const canWrite = userCan(user, "content.write");
  const today = new Date().toISOString().slice(0, 10);

  return (
    <div className="mx-auto max-w-[860px]">
      <header className="mb-6 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-[22px] font-bold text-paper-text lg:text-[26px]">Blog</h1>
          <p className="mt-1 text-[13.5px] text-paper-text-muted">Trending trips, stories and journals. Drafts stay hidden until you publish.</p>
        </div>
        {canWrite && (
          <Link href="/admin/blog/new" className="tap inline-flex h-9 items-center rounded-full bg-accent px-4 text-[13px] font-semibold text-white">
            + New post
          </Link>
        )}
      </header>
      <ul className="divide-y divide-paper-line rounded-2xl border border-paper-line bg-card">
        {posts.map((post) => {
          const scheduled = post.status === "published" && String(post.date) > today;
          return (
            <li key={post.slug}>
              <Link href={`/admin/blog/${post.slug}`} className="flex items-center gap-3 px-4 py-3 hover:bg-paper-dim/50">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[14px] font-semibold text-paper-text">{post.title}</p>
                  <p className="text-[12px] text-paper-text-faint">
                    {categoryLabel(post.category)} · {formatPostDate(post.date)}
                    {post.builtIn ? " · came with the site" : ""}
                  </p>
                </div>
                <span className={`shrink-0 rounded-full px-2.5 py-0.5 text-[11.5px] font-semibold ${BADGE[post.status] ?? BADGE.draft}`}>
                  {scheduled ? "Scheduled" : (post.status ?? "draft").replace(/^\w/, (c) => c.toUpperCase())}
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
