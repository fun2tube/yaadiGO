import { getUser } from "@/lib/cms/users";
import { CONTACT } from "@/lib/site";
import { defaultContent } from "@/lib/crm/quote-content";
import { listRecords } from "@/lib/cms/records";
import { BOOKINGS } from "@/lib/cms/bookings";
import { getTrip, getTrips } from "@/lib/cms/catalogue";
import { getImage } from "@/lib/media";

/**
 * The content block a quotation is shown with — on the customer's page and in
 * its PDF alike, so the two can never disagree.
 *
 * Older quotations predate the content block; defaults fill it so nothing
 * renders as an empty document.
 *
 * The named human is resolved at render rather than stored, so it follows a
 * transfer: when a lead moves to another salesperson, the customer's copy
 * shows whoever is answerable NOW. Falls back to the company number if the
 * owner has no mobile recorded — never to nothing.
 */
export async function customerContent(quotation) {
  const content = { ...defaultContent(quotation), ...(quotation.content ?? {}) };
  const owner = quotation.ownerId ? await getUser(quotation.ownerId) : null;
  if (owner) {
    content.owner = { name: owner.name, phone: owner.phone ?? CONTACT.phone ?? null };
  }
  return content;
}


/**
 * Fill a quotation's empty day plan and photo from the trip it was made for.
 *
 * A quotation made from a fixed-departure booking request carries prices but
 * no days and no picture, so its PDF was a price list (Dec 22, Chakrata). The
 * trip already has both on the website. The trip comes from the booking
 * request on the same lead, or else from a published trip with the same
 * title. Anything the salesperson set on the quotation wins.
 */
export async function withTripDetails(quotation, content) {
  const hasDays = Boolean(quotation?.itinerary?.days?.length);
  const hasHero = Boolean(content?.heroImageId || content?.heroImageUrl);
  if (hasDays && hasHero) return { quotation, content };

  const tour = await tripFor(quotation).catch(() => null);
  if (!tour) return { quotation, content };

  const days = hasDays ? quotation.itinerary.days : tripDays(tour);
  const heroId = hasHero ? null : [tour.coverImageId, tour.cardImageId, tour.slug].find((id) => id && getImage(id));

  return {
    quotation: days?.length && !hasDays ? { ...quotation, itinerary: { ...(quotation.itinerary ?? {}), days } } : quotation,
    content: heroId ? { ...content, heroImageId: heroId } : content,
  };
}

export function tripDays(tour) {
  return (tour?.itinerary ?? [])
    .filter((d) => d && (d.title || d.detail))
    .map((d, i) => ({
      day: Number(d.day) || i + 1,
      title: d.title ?? `Day ${i + 1}`,
      summary: d.detail ?? d.summary ?? null,
      imageId: d.imageId ?? null,
      imageUrl: d.imageUrl ?? null,
    }));
}

async function tripFor(quotation) {
  if (quotation?.leadId) {
    const bookings = await listRecords(BOOKINGS);
    const slug = bookings.find((b) => b.leadId === quotation.leadId && b.tripSlug)?.tripSlug;
    if (slug) {
      const tour = await getTrip(slug, { includeUnpublished: true });
      if (tour) return tour;
    }
  }
  const title = String(quotation?.title ?? "").trim().toLowerCase();
  if (!title) return null;
  const trips = await getTrips();
  return trips.find((t) => String(t.title ?? "").trim().toLowerCase() === title) ?? null;
}
