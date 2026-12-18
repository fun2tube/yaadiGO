import JsonLd from "@/components/json-ld";
import { breadcrumbSchema, webPageSchema } from "@/lib/seo/page-meta";
import { SITE_URL } from "@/lib/site";

// Structured data for this page: what kind of page it is, and its place in
// the site (shown as a breadcrumb trail in search results).
const schema = [
  webPageSchema({ type: "AboutPage", path: "/about", name: "About YaadiGo — Group Tours, Custom Trips & Corporate Travel", description: "YaadiGo Networks Pvt Ltd runs fixed-departure group tours, customized trips and a Corporate Travel Desk. How each works, and what we do not claim.", extra: { mainEntity: { "@id": `${SITE_URL}/#organization` } } }),
  breadcrumbSchema([["About", "/about"]]),
];

export default function Layout({ children }) {
  return (
    <>
      <JsonLd data={schema} />
      {children}
    </>
  );
}
