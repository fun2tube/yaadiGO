import "server-only";

import { getRecord, listRecords, updateRecord, upsertBy } from "@/lib/cms/records";
import { cleanReview, publicName, REVIEW_STATUSES, tripEnded } from "@/lib/reviews/shared";

export const REVIEWS = "reviews";

export async function listReviews() {
  const rows = await listRecords(REVIEWS).catch(() => []);
  return rows.sort((a, b) => String(b.createdAt ?? "").localeCompare(String(a.createdAt ?? "")));
}

/** Approved reviews of one trip, newest first, for the trip page. */
export async function tripReviews(slug) {
  return (await listReviews()).filter((r) => r.tripSlug === slug && r.status === "approved");
}

export async function reviewForBooking(bookingId) {
  return (await listReviews()).find((r) => r.bookingId === bookingId) ?? null;
}

/**
 * Save a traveller's review from their ticket. The ticket proves the booking;
 * the trip must be over and the booking paid. A second send edits the first
 * and puts it back in the queue.
 */
export async function submitReview({ ticket, input, now = Date.now() }) {
  if (!ticket || ticket.state !== "confirmed") return { error: "Only a confirmed booking can be reviewed." };
  if (!tripEnded(ticket.departure, now)) return { error: "You can review the trip once it's over." };
  const { review, error } = cleanReview(input);
  if (error) return { error };
  const { booking, hold } = ticket;
  const saved = await upsertBy(REVIEWS, "bookingId", booking.id, {
    bookingId: booking.id,
    tripSlug: hold.tripSlug,
    tripTitle: booking.tripTitle,
    departureStart: ticket.departure.start,
    name: publicName(booking.name),
    rating: review.rating,
    text: review.text,
    status: "pending",
    createdAt: new Date(now).toISOString(),
  });
  return { review: saved };
}

export async function moderateReview(id, status) {
  if (!REVIEW_STATUSES.includes(status)) return { error: "Unknown status." };
  const row = await getRecord(REVIEWS, id);
  if (!row) return { error: "That review is gone." };
  return { review: await updateRecord(REVIEWS, id, { status, moderatedAt: new Date().toISOString() }) };
}
