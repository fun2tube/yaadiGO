import { getTrips } from "@/lib/cms/catalogue";
import { publishedPosts } from "@/lib/blog";
import { getDestinations } from "@/lib/cms/catalogue";
import { SITE_URL } from "@/lib/site";
import { tripImages } from "@/lib/media";

// Google and Bing read <image:image> entries: every photo a page shows, as an
// absolute URL, so trip photos can rank in image search.
const abs = (src) => (/^https?:/.test(src) ? src : `${SITE_URL}${src.startsWith("/") ? "" : "/"}${src}`);
const photos = (slug, coverId) => tripImages(slug, coverId).map((img) => abs(img.src));

// Rendered per request: an unpublished trip must disappear from the sitemap the
// moment staff hide it, and a build-time sitemap cannot know about CMS edits.
export const dynamic = "force-dynamic";

export default async function sitemap() {
  // Unpublished trips and destinations must not be advertised to crawlers.
  const groupTours = await getTrips();
  const packages = await getDestinations();

  // A real date or none. Stamping every URL "modified now" on each request
  // teaches Google to ignore lastmod for the whole site.
  const when = (value) => {
    const date = value ? new Date(value) : null;
    return date && !Number.isNaN(date.getTime()) ? { lastModified: date } : {};
  };
  const newest = (dates) => dates.filter(Boolean).map((d) => new Date(d)).filter((d) => !Number.isNaN(d.getTime())).sort((a, b) => b - a)[0];

  const staticRoutes = [
    { url: `${SITE_URL}/`, changeFrequency: "weekly", priority: 1 },
    { url: `${SITE_URL}/group-tours`, changeFrequency: "daily", priority: 0.9 },
    { url: `${SITE_URL}/plan`, changeFrequency: "monthly", priority: 0.9 },
    { url: `${SITE_URL}/chat`, changeFrequency: "weekly", priority: 0.8 },
    { url: `${SITE_URL}/customized-tours`, changeFrequency: "monthly", priority: 0.9 },
    { url: `${SITE_URL}/corporate`, changeFrequency: "monthly", priority: 0.9 },
    { url: `${SITE_URL}/about`, changeFrequency: "yearly", priority: 0.5 },
    { url: `${SITE_URL}/contact`, changeFrequency: "yearly", priority: 0.6 },
    { url: `${SITE_URL}/blog`, changeFrequency: "weekly", priority: 0.7 },
    { url: `${SITE_URL}/offers`, changeFrequency: "weekly", priority: 0.6 },
    { url: `${SITE_URL}/privacy`, changeFrequency: "yearly", priority: 0.2 },
    { url: `${SITE_URL}/terms`, changeFrequency: "yearly", priority: 0.2 },
    { url: `${SITE_URL}/refunds`, changeFrequency: "yearly", priority: 0.2 },
    { url: `${SITE_URL}/cookies`, changeFrequency: "yearly", priority: 0.2 },
    { url: `${SITE_URL}/credits`, changeFrequency: "monthly", priority: 0.2 },
  ];
  // Listing pages change when a trip on them does.
  const toursChanged = newest(groupTours.map((t) => t.updatedAt));
  const packagesChanged = newest(packages.map((p) => p.updatedAt));
  for (const entry of staticRoutes) {
    if (entry.url.endsWith("/group-tours") && toursChanged) entry.lastModified = toursChanged;
    if (entry.url.endsWith("/customized-tours") && packagesChanged) entry.lastModified = packagesChanged;
  }

  const tourRoutes = groupTours.map((tour) => ({
    url: `${SITE_URL}/group-tours/${tour.slug}`,
    ...when(tour.updatedAt),
    images: photos(tour.slug, tour.coverImageId || tour.cardImageId),
    changeFrequency: "weekly",
    priority: 0.8,
  }));

  const packageRoutes = packages.map((pkg) => ({
    url: `${SITE_URL}/customized-tours/${pkg.slug}`,
    ...when(pkg.updatedAt),
    images: photos(pkg.slug, pkg.coverImageId || pkg.cardImageId),
    changeFrequency: "monthly",
    priority: 0.8,
  }));

  const posts = await publishedPosts();
  const postRoutes = posts.map((post) => ({
    url: `${SITE_URL}/blog/${post.slug}`,
    ...when(post.updatedAt ?? post.date),
    ...(post.cover ? { images: [abs(post.cover)] } : {}),
    changeFrequency: "monthly",
    priority: 0.6,
  }));

  return [...staticRoutes, ...tourRoutes, ...packageRoutes, ...postRoutes];
}
