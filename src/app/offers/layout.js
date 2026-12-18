import JsonLd from "@/components/json-ld";
import { breadcrumbSchema, webPageSchema } from "@/lib/seo/page-meta";

// Structured data for this page: what kind of page it is, and its place in
// the site (shown as a breadcrumb trail in search results).
const schema = [
  webPageSchema({ type: "WebPage", path: "/offers", name: "Offers and trip codes", description: "Current YaadiGo offer codes for group trips. Type the code when you grab your seat and the price drops before you pay." }),
  breadcrumbSchema([["Offers", "/offers"]]),
];

export default function Layout({ children }) {
  return (
    <>
      <JsonLd data={schema} />
      {children}
    </>
  );
}
