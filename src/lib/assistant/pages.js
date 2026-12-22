import { userCan } from "@/lib/crm/schema";
import { TABS } from "@/components/cms/admin-nav-items";

/** Every screen the assistant can open for this person: the menu they already have, and the new-post page. */
export function pagesFor(user) {
  const pages = TABS.filter((t) => !t.permission || [t.permission, ...(t.alsoPermission ?? [])].some((p) => userCan(user, p)))
    .map((t) => ({ key: t.href.split("/")[2] ?? "home", href: t.href, label: t.label }));
  if (userCan(user, "content.write")) pages.push({ key: "new-blog-post", href: "/admin/blog/new", label: "New blog post" });
  return pages;
}
