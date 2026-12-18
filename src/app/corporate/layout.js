import JsonLd from "@/components/json-ld";
import { breadcrumbSchema, webPageSchema } from "@/lib/seo/page-meta";

// Structured data for the companies page and its breadcrumb trail.
const schema = [
  webPageSchema({
    path: "/corporate",
    name: "YaadiGo for Companies: Team Offsites, MICE & Travel Desk",
    description:
      "Team offsites, conferences, incentive trips and business travel. Send YaadiGo a short brief and get options and prices back.",
  }),
  breadcrumbSchema([["For companies", "/corporate"]]),
];

export default function Layout({ children }) {
  return (
    <>
      <JsonLd data={schema} />
      {children}
    </>
  );
}
