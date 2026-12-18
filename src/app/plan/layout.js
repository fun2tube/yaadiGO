import JsonLd from "@/components/json-ld";
import { breadcrumbSchema, webPageSchema } from "@/lib/seo/page-meta";

// Structured data for this page: what kind of page it is, and its place in
// the site (shown as a breadcrumb trail in search results).
const schema = [
  webPageSchema({ type: "WebPage", path: "/plan", name: "AI Trip Planner — Build a Day-by-Day Itinerary Free", description: "Describe your trip and get a free day-by-day itinerary in under a minute: real places, honest costs, seasonal warnings. Then a YaadiGo expert prices it." }),
  breadcrumbSchema([["AI trip planner", "/plan"]]),
];

export default function Layout({ children }) {
  return (
    <>
      <JsonLd data={schema} />
      {children}
    </>
  );
}
