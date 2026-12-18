import JsonLd from "@/components/json-ld";
import { breadcrumbSchema, webPageSchema } from "@/lib/seo/page-meta";

// Structured data for this page: what kind of page it is, and its place in
// the site (shown as a breadcrumb trail in search results).
const schema = [
  webPageSchema({ type: "WebPage", path: "/refunds", name: "Cancellations & Refunds", description: "How cancelling a YaadiGo trip works: the three cancellation policies for partner trips, what comes back, and how refunds are paid." }),
  breadcrumbSchema([["Cancellations and refunds", "/refunds"]]),
];

export default function Layout({ children }) {
  return (
    <>
      <JsonLd data={schema} />
      {children}
    </>
  );
}
