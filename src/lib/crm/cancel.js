import "server-only";

import { getRecord, updateRecord } from "@/lib/cms/records";
import { BOOKINGS, setBookingStatus } from "@/lib/cms/bookings";
import { getTrip } from "@/lib/cms/catalogue";
import { emit } from "@/lib/crm/events";
import { paymentsFor } from "@/lib/crm/payments";
import { customerPaid, customerRefund } from "@/lib/crm/cancel-shared";
import { policyFor, todayInIndia } from "@/lib/marketplace/checkout-shared";

const rupees = (n) => `₹${Number(n).toLocaleString("en-IN")}`;

// Two taps on a slow phone must not cancel, and tell everyone, twice.
const cancelling = new Set();

/** Group dates carry a policy; a custom trip's terms are on its quote. */
export async function cancelQuote(booking, { today = todayInIndia() } = {}) {
  const [payments, tour] = await Promise.all([
    paymentsFor(booking.id),
    booking.departureId && booking.tripSlug ? getTrip(booking.tripSlug, { includeUnpublished: true }) : null,
  ]);
  const departure = tour?.departures.find((d) => d.id === booking.departureId) ?? null;
  return {
    ...customerRefund({
      total: booking.total,
      payments,
      policyId: departure ? policyFor(departure) : null,
      start: departure?.start ?? booking.departureStart,
      today,
    }),
    departure,
    payments,
  };
}

/**
 * Cancel a booking: seats back on sale, what is owed written down, everyone
 * told. It never moves money: accounts sends the refund from Payments.
 *
 * @param by      "customer" or "yaadigo"
 * @param refund  rupees to send back from here; null keeps everything paid
 * @param sent    rupees a refund already sent just now (the refund came first)
 */
export async function cancelBooking(bookingId, { by, refund = 0, reason = "", actor = null, sent = 0 }) {
  if (cancelling.has(bookingId)) return { ok: true, already: true };
  cancelling.add(bookingId);
  try {
    const booking = await getRecord(BOOKINGS, bookingId);
    if (!booking) return { ok: false, message: "No such booking." };
    if (booking.status === "cancelled") return { ok: true, already: true };
    if (booking.status === "completed") return { ok: false, message: "This trip is over. It can't be cancelled." };

    const paid = customerPaid(await paymentsFor(bookingId));
    const back = Math.min(paid, Math.max(0, Number(refund) || 0));
    const at = new Date().toISOString();
    const who = by === "customer" ? "Cancelled by the customer" : "Cancelled by YaadiGo";
    const money = sent > 0 ? `${rupees(sent)} refunded.` : back > 0 ? `${rupees(back)} to refund.` : paid > 0 ? "No refund due." : "Nothing was paid.";

    const done = await setBookingStatus(bookingId, "cancelled", { note: [`${who}.`, reason, money].filter(Boolean).join(" ") });
    if (!done.ok) return done;
    await updateRecord(BOOKINGS, bookingId, {
      cancellation: { by, at, reason: reason || null, byName: actor?.name ?? null, keep: Math.round((paid - back) * 100) / 100, refund: sent > 0 ? sent : back },
    });

    const tour = booking.tripSlug ? await getTrip(booking.tripSlug, { includeUnpublished: true }).catch(() => null) : null;
    const agentId = tour?.departures.find((d) => d.id === booking.departureId)?.agentId ?? null;
    const when = booking.departureLabel ?? booking.departureStart ?? "";
    await emit(
      "booking.cancelled",
      {
        agentId,
        customerName: booking.name,
        customerPhone: booking.phone,
        customerEmail: booking.email,
        reference: booking.reference,
        summary: `${booking.tripTitle} · ${when} · ${who.toLowerCase()} · ${money}`,
        customerMessage: [
          `Your booking ${booking.reference} for ${booking.tripTitle}, ${when} is cancelled.`,
          sent > 0
            ? `We have sent back ${rupees(sent)}.`
            : back > 0
              ? `We will send ${rupees(back)} back to the account you paid from.`
              : paid > 0
                ? "Under the cancellation policy for this date, no refund is due."
                : null,
        ].filter(Boolean).join(" "),
        agentMessage: `Booking ${booking.reference} on ${booking.tripTitle}, ${when} is cancelled: ${booking.name}, ${booking.travellers} travelling. The seats are open again.`,
      },
      { bookingId, leadId: booking.leadId, ownerId: booking.salesOwnerId, actorId: actor?.id ?? null, actorName: actor?.name ?? null }
    );
    return { ok: true, refund: back };
  } finally {
    cancelling.delete(bookingId);
  }
}
