import JsonLd from "@/components/json-ld";
import { breadcrumbSchema, webPageSchema } from "@/lib/seo/page-meta";

// Structured data for this page: what kind of page it is, and its place in
// the site (shown as a breadcrumb trail in search results).
const schema = [
  webPageSchema({ type: "WebPage", path: "/terms", name: "Terms & Booking Conditions", description: "The terms on which YaadiGo Networks Pvt Ltd quotes, books and operates group tours, customized trips and corporate travel." }),
  breadcrumbSchema([["Terms and booking conditions", "/terms"]]),
];

export default function Layout({ children }) {
  return (
    <>
      <JsonLd data={schema} />
      {children}
    </>
  );
}
