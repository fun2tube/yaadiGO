import { SITE_NAME, SITE_URL } from "@/lib/site";

// Shared pieces for every public page's metadata and structured data.
//
// Next.js does not merge `openGraph` from the root layout field by field: a
// page that sets no `openGraph` of its own is shared with the HOME page's
// title, description and URL. `withShareCard` gives each page its own card,
// built from the title, description and canonical it already declares.

const TEMPLATE = (title) => `${title} | ${SITE_NAME}`;

function fullTitle(title) {
  if (!title) return null;
  if (typeof title === "string") return TEMPLATE(title);
  return title.absolute ?? (title.default ? TEMPLATE(title.default) : null);
}

export const absoluteUrl = (path = "/") => (/^https?:/.test(path) ? path : `${SITE_URL}${path.startsWith("/") ? "" : "/"}${path}`);

/** Add this page's own Open Graph and Twitter tags to its metadata. */
export function withShareCard(metadata, { type = "website", image = "/opengraph-image" } = {}) {
  const title = fullTitle(metadata.title);
  const path = metadata.alternates?.canonical ?? "/";
  const description = metadata.description;
  return {
    ...metadata,
    openGraph: {
      type,
      siteName: SITE_NAME,
      locale: "en_IN",
      url: absoluteUrl(path),
      ...(title ? { title } : {}),
      ...(description ? { description } : {}),
      images: [{ url: image, width: 1200, height: 630, alt: title ?? SITE_NAME }],
      ...metadata.openGraph,
    },
    twitter: {
      card: "summary_large_image",
      ...(title ? { title } : {}),
      ...(description ? { description } : {}),
      images: [image],
      ...metadata.twitter,
    },
  };
}

/**
 * BreadcrumbList for a page: `trail` is [[name, path], ...] after Home.
 * Google shows it in place of the URL in results.
 */
export function breadcrumbSchema(trail) {
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [["Home", "/"], ...trail].map(([name, path], i) => ({
      "@type": "ListItem",
      position: i + 1,
      name,
      item: absoluteUrl(path),
    })),
  };
}

/**
 * The page itself, tied to the organisation and website declared once in the
 * root layout, so search engines and AI answers read the site as one entity.
 */
export function webPageSchema({ type = "WebPage", path, name, description, extra = {} }) {
  return {
    "@context": "https://schema.org",
    "@type": type,
    "@id": `${absoluteUrl(path)}#webpage`,
    url: absoluteUrl(path),
    name,
    ...(description ? { description } : {}),
    inLanguage: "en-IN",
    isPartOf: { "@id": `${SITE_URL}/#website` },
    about: { "@id": `${SITE_URL}/#organization` },
    publisher: { "@id": `${SITE_URL}/#organization` },
    ...extra,
  };
}
