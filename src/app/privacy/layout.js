import JsonLd from "@/components/json-ld";
import { breadcrumbSchema, webPageSchema } from "@/lib/seo/page-meta";

// Structured data for this page: what kind of page it is, and its place in
// the site (shown as a breadcrumb trail in search results).
const schema = [
  webPageSchema({ type: "WebPage", path: "/privacy", name: "Privacy Policy", description: "How YaadiGo Networks Pvt Ltd collects, uses, shares and retains personal data from this website and from travel bookings." }),
  breadcrumbSchema([["Privacy policy", "/privacy"]]),
];

export default function Layout({ children }) {
  return (
    <>
      <JsonLd data={schema} />
      {children}
    </>
  );
}
