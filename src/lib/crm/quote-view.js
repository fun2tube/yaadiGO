import { getUser } from "@/lib/cms/users";
import { CONTACT } from "@/lib/site";
import { defaultContent, defaultOverview } from "@/lib/crm/quote-content";
import { planDays } from "@/lib/crm/quote-trips";
import { getRecord, listRecords } from "@/lib/cms/records";
const LEADS = "leads";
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
 * shows whoever is answerable NOW, on the company's own number.
 */
export async function customerContent(quotation) {
  const content = { ...defaultContent(quotation), ...(quotation.content ?? {}) };
  if (quotation.status === "draft" && !quotation.content?.overview) content.overview = openingText(quotation);
  const owner = quotation.ownerId ? await getUser(quotation.ownerId) : null;
  if (owner) {
    // The desk's number, never the salesperson's own mobile (Pankaj, 25 Dec 2026).
    content.owner = { name: owner.name, phone: CONTACT.phone ?? null };
  }
  return content;
}

/**
 * The first lines the customer reads: what the salesperson wrote in "the
 * pitch", or the standard line. The pitch used to be hidden behind the
 * standard line unless somebody typed it a second time under "How it looks".
 */
export function openingText(quotation) {
  return String(quotation.summary ?? "").trim() || defaultOverview(quotation);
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
  // Decided on the quotation itself, by staff or by sending it.
  if (content?.planKept) return { quotation, content };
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

export const tripDays = planDays;

async function tripFor(quotation) {
  if (quotation?.leadId) {
    const bookings = await listRecords(BOOKINGS);
    const slug = bookings.find((b) => b.leadId === quotation.leadId && b.tripSlug)?.tripSlug;
    if (slug) {
      const tour = await getTrip(slug, { includeUnpublished: true });
      if (tour) return tour;
    }
  }
  const trips = await getTrips();
  // A booking request from a trip page stores the trip's own title as the
  // lead's destination, so that is the surest name to match.
  const lead = quotation?.leadId ? await getRecord(LEADS, quotation.leadId).catch(() => null) : null;
  const names = [lead?.destination, quotation?.title, quotation?.destination].map(norm).filter(Boolean);
  const exact = trips.find((t) => names.includes(norm(t.title)));
  if (exact) return exact;

  // Otherwise one trip whose place name leads the quotation's title, and only
  // when exactly one trip fits: a wrong trip's days are worse than none.
  const text = [quotation?.title, quotation?.destination, lead?.destination].map(norm).join(" ");
  const fits = trips.filter((t) => {
    const place = norm(t.title).split(" ")[0];
    return place && place.length > 3 && text.split(" ").includes(place);
  });
  return fits.length === 1 ? fits[0] : null;
}

function norm(value) {
  return String(value ?? "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}
