import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import PostEditor from "@/components/cms/post-editor";
import { currentUser } from "@/lib/cms/auth";
import { userCan } from "@/lib/crm/schema";
import { getAnyPost } from "@/lib/blog";
import { bodyToText, faqsToText } from "@/lib/blog/shared";

export const metadata = { title: "Edit post" };
export const dynamic = "force-dynamic";

export default async function EditPost({ params }) {
  const user = await currentUser();
  if (!userCan(user, "content.read") && !userCan(user, "content.write")) redirect("/admin");
  const { slug } = await params;
  const post = slug === "new" ? null : await getAnyPost(slug);
  if (slug !== "new" && (!post || post.redirectTo)) notFound();

  const initial = post
    ? {
        title: post.title,
        slug: post.slug,
        excerpt: post.excerpt ?? "",
        category: post.category ?? "guides",
        tags: (post.tags ?? []).join(", "),
        cover: post.cover ?? "",
        coverAlt: post.coverAlt ?? "",
        author: post.author ?? "",
        bodyText: bodyToText(post.body ?? []),
        faqsText: faqsToText(post.faqs ?? []),
        status: post.status ?? "draft",
        date: post.date,
        seoTitle: post.seoTitle ?? "",
        seoDescription: post.seoDescription ?? "",
      }
    : null;

  return (
    <div className="mx-auto max-w-[860px]">
      <header className="mb-5">
        <Link href="/admin/blog" className="text-[12px] font-medium text-paper-text-faint hover:text-accent">
          Blog
        </Link>
        <h1 className="mt-1 font-display text-[22px] font-bold text-paper-text">{post ? "Edit post" : "New post"}</h1>
      </header>
      <PostEditor initial={initial} canWrite={userCan(user, "content.write")} />
    </div>
  );
}
