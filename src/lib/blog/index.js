import "server-only";

import { listRecords, upsertBy } from "@/lib/cms/records";
import { posts as OLDER } from "@/lib/posts";
import { guides as GUIDES } from "@/lib/guides";
import { cleanPost } from "./shared";

/**
 * Blog posts: the ones written in admin, plus the ones that ship in
 * lib/posts.js. A post saved in admin with the same address replaces the
 * built-in one, so a built-in post can be edited or hidden without a deploy.
 */
export const POSTS = "posts";

const BUILT_IN = [...GUIDES, ...OLDER];

const builtIn = () =>
  BUILT_IN.map((p) => ({ category: "guides", tags: [], cover: null, faqs: [], ...p, status: "published", builtIn: true }));

async function allPosts() {
  const saved = await listRecords(POSTS).catch(() => []);
  const bySlug = new Map(builtIn().map((p) => [p.slug, p]));
  for (const row of saved) {
    if (!row?.slug) continue;
    bySlug.set(row.slug, { ...row, builtIn: bySlug.has(row.slug) || Boolean(row.builtIn) });
  }
  return [...bySlug.values()].sort((a, b) => String(b.date).localeCompare(String(a.date)));
}

const today = () => new Date().toISOString().slice(0, 10);

/** Published posts, newest first. A post dated in the future waits for its day. */
export async function publishedPosts() {
  const now = today();
  return (await allPosts()).filter((p) => p.status === "published" && String(p.date) <= now);
}

/** Every post, drafts and hidden ones included, for admin. Old addresses of renamed posts are left out. */
export async function adminPosts() {
  return (await allPosts()).filter((p) => !p.redirectTo);
}

/** Where an old address of a renamed post now points, if anywhere. */
export async function postRedirect(slug) {
  return (await allPosts()).find((p) => p.slug === slug)?.redirectTo ?? null;
}

export async function getPublishedPost(slug) {
  return (await publishedPosts()).find((p) => p.slug === slug) ?? null;
}

export async function getAnyPost(slug) {
  return (await allPosts()).find((p) => p.slug === slug) ?? null;
}

export class PostError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.status = status;
  }
}

/** Save a post. `previousSlug` is the address it had before, if it is being renamed. */
export async function savePost(input, { by, previousSlug } = {}) {
  const { post, error } = cleanPost(input);
  if (error) throw new PostError(error);
  const existing = await getAnyPost(post.slug);
  if (existing && post.slug !== previousSlug) throw new PostError("Another post already uses that address.");
  // The editor does not show these, so an edit must not drop them.
  const before = existing ?? (previousSlug ? await getAnyPost(previousSlug) : null);
  const kept = Object.fromEntries(["about", "trips", "sources"].filter((k) => before?.[k]).map((k) => [k, before[k]]));
  const record = { ...kept, ...post, updatedByName: by ?? null, updatedAt: new Date().toISOString() };
  await upsertBy(POSTS, "slug", post.slug, record);
  if (previousSlug && previousSlug !== post.slug) {
    // The old address stops showing the post; hide it rather than delete, so
    // a built-in post with that address does not come back.
    await upsertBy(POSTS, "slug", previousSlug, { slug: previousSlug, title: post.title, status: "hidden", body: [], date: post.date, redirectTo: post.slug });
  }
  return record;
}
