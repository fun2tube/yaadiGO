import JsonLd from "@/components/json-ld";
import { breadcrumbSchema, webPageSchema } from "@/lib/seo/page-meta";

// Structured data for this page: what kind of page it is, and its place in
// the site (shown as a breadcrumb trail in search results).
const schema = [
  webPageSchema({ type: "WebPage", path: "/credits", name: "Photo Credits", description: "Photographers and licences for the images used on yaadigo.com. All photography is freely licensed and cleared for commercial use." }),
  breadcrumbSchema([["Photo credits", "/credits"]]),
];

export default function Layout({ children }) {
  return (
    <>
      <JsonLd data={schema} />
      {children}
    </>
  );
}
