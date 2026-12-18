import JsonLd from "@/components/json-ld";
import { breadcrumbSchema, webPageSchema } from "@/lib/seo/page-meta";

// Structured data for this page: what kind of page it is, and its place in
// the site (shown as a breadcrumb trail in search results).
const schema = [
  webPageSchema({ type: "WebPage", path: "/cookies", name: "Cookies", description: "The cookies YaadiGo uses, what each one is for, and how to change your choice." }),
  breadcrumbSchema([["Cookies", "/cookies"]]),
];

export default function Layout({ children }) {
  return (
    <>
      <JsonLd data={schema} />
      {children}
    </>
  );
}
