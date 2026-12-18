import JsonLd from "@/components/json-ld";
import { breadcrumbSchema, webPageSchema } from "@/lib/seo/page-meta";
import { SITE_URL } from "@/lib/site";

// Structured data for this page: what kind of page it is, and its place in
// the site (shown as a breadcrumb trail in search results).
const schema = [
  webPageSchema({ type: "ContactPage", path: "/contact", name: "Contact YaadiGo — Trip Planning & Corporate Travel", description: "Reach the YaadiGo travel desk about a group tour, a customized trip or a corporate travel account. Call, WhatsApp or email our Kalkaji, New Delhi office.", extra: { mainEntity: { "@id": `${SITE_URL}/#organization` } } }),
  breadcrumbSchema([["Contact", "/contact"]]),
];

export default function Layout({ children }) {
  return (
    <>
      <JsonLd data={schema} />
      {children}
    </>
  );
}
