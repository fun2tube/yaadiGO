import JsonLd from "@/components/json-ld";
import { breadcrumbSchema, webPageSchema } from "@/lib/seo/page-meta";

// Structured data for this page: what kind of page it is, and its place in
// the site (shown as a breadcrumb trail in search results).
const schema = [
  webPageSchema({ type: "WebPage", path: "/chat", name: "Ask Yaadi: find a group trip or plan your own", description: "Tell Yaadi where, when and your budget. Get live YaadiGo group departures back in seconds, or have a local expert plan a trip around you." }),
  breadcrumbSchema([["Ask Yaadi", "/chat"]]),
];

export default function Layout({ children }) {
  return (
    <>
      <JsonLd data={schema} />
      {children}
    </>
  );
}
