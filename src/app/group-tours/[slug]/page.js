import { notFound, permanentRedirect } from "next/navigation";
import { groupTours } from "@/lib/tours";
import { redirectFor } from "@/lib/cms/trips";
import { getDestinations, getTrip, getTrips } from "@/lib/cms/catalogue";
import { publishedPosts } from "@/lib/blog";
import { guidesFor, similarTrips } from "@/lib/site/related";
import { groupAnswer, groupFacts, plainDuration, searchDescription } from "@/lib/site/in-short";
import { tripRow } from "@/components/site/trip-list";
import SiteNav from "@/components/site-nav";
import Reveal from "@/components/reveal";
import ScrollProgress from "@/components/scroll-progress";
import SocialVideo from "@/components/social-video";
import SiteFooter from "@/components/site-footer";
import TourDetail from "@/components/tour-detail";
import { getSiteSettings } from "@/lib/cms/site-settings";
import TripReviews from "@/components/reviews/trip-reviews";
import { tripReviews } from "@/lib/reviews";
import JsonLd from "@/components/json-ld";
import { tripSchema as buildTripSchema } from "@/lib/seo/trip-schema";
import { SITE_URL } from "@/lib/site";
import { getImage } from "@/lib/media";

export function generateStaticParams() {
  return groupTours.map((t) => ({ slug: t.slug }));
}

export async function generateMetadata({ params }) {
  const { slug } = await params;
  // The merged catalogue, so admin-created and renamed trips get their own
  // title and price here, not just the trips that started in code.
  const tour = await getTrip(slug);
  if (!tour) return {};
  const cover = getImage(tour.coverImageId || tour.cardImageId || tour.slug);
  const facts = `${plainDuration(tour.duration)}${tour.price ? ` from ₹${tour.price.toLocaleString("en-IN")} per person` : ""}${tour.departureCount ? `, next date ${tour.nextDeparture}` : ""}.`;
  const description = searchDescription(facts, tour.heroNote);
  return {
    title: `${tour.title}, ${tour.duration} Group Trip`,
    ...(tour.unlisted ? { robots: { index: false, follow: false } } : {}),
    description,
    alternates: { canonical: `/group-tours/${tour.slug}` },
    // The trip's own photo, so a link pasted into WhatsApp or Instagram shows
    // the place, not a bare URL. Sharing is how most of these seats sell.
    openGraph: {
      type: "website",
      title: tour.title,
      description,
      url: `/group-tours/${tour.slug}`,
      ...(cover ? { images: [{ url: cover.src, alt: cover.alt }] } : {}),
    },
    twitter: { card: "summary_large_image", title: tour.title, description },
  };
}

export default async function TourDetailPage({ params }) {
  const { slug } = await params;
  // Unpublished trips 404 rather than rendering — a page nobody can reach
  // from a listing is still a page someone has the link to.
  const tour = await getTrip(slug);
  if (!tour) {
    // An archived trip forwards its old URL rather than 404ing.
    const target = await redirectFor(slug);
    if (target) permanentRedirect(target);
    notFound();
  }

  // Trips and guides about the same places, not the first three in the list.
  const [allGroup, allCustomised, posts] = await Promise.all([getTrips(), getDestinations(), publishedPosts()]);
  const related = similarTrips(tour, allGroup);
  const similar = similarTrips(tour, allCustomised, { min: 10 }).map(tripRow);
  const guides = guidesFor(tour, posts).map(({ slug: s, title, excerpt }) => ({ slug: s, title, excerpt }));

  const reviews = await tripReviews(tour.slug).catch(() => []);
  const cover = getImage(tour.coverImageId || tour.cardImageId || tour.slug);
  const tripSchema = buildTripSchema(tour, { image: cover?.src, reviews });

  // The FAQ is rendered on this page under "Questions people ask before
  // booking" but was never marked up, so the one block of content most likely
  // to be lifted into a search result or an assistant answer was invisible to
  // both. /customized-tours/[slug] and the blog template already did this —
  // the trip template was the odd one out.
  //
  // Built from `tour.faq`, the same array the page renders, so the schema
  // cannot drift from what the visitor actually reads.
  const faqSchema = tour.faq?.length
    ? {
        "@context": "https://schema.org",
        "@type": "FAQPage",
        mainEntity: tour.faq.map((item) => ({
          "@type": "Question",
          name: item.q,
          acceptedAnswer: { "@type": "Answer", text: item.a },
        })),
      }
    : null;

  const breadcrumbSchema = {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [
      { "@type": "ListItem", position: 1, name: "Home", item: SITE_URL },
      { "@type": "ListItem", position: 2, name: "Group Tours", item: `${SITE_URL}/group-tours` },
      { "@type": "ListItem", position: 3, name: tour.title, item: `${SITE_URL}/group-tours/${tour.slug}` },
    ],
  };

  return (
    <>
      <JsonLd data={tripSchema} />
      <JsonLd data={breadcrumbSchema} />
      {faqSchema ? <JsonLd data={faqSchema} /> : null}
      <ScrollProgress />
      <Reveal />
      <SiteNav />
      <main className="pt-[84px]">
        <TourDetail
          tour={tour}
          related={related}
          similar={similar}
          guides={guides}
          inShort={{ answer: groupAnswer(tour), facts: groupFacts(tour) }}
          seatsNote={(await getSiteSettings()).nudges.seats} />
        <TripReviews reviews={reviews} />
      </main>
      <SocialVideo tripSlug={tour.slug} heading="On this trip" />
      <SiteFooter />
    </>
  );
}
