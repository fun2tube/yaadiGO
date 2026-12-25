import "server-only";

import { getRecord, updateRecord } from "@/lib/cms/records";
import { BOOKINGS, setBookingStatus } from "@/lib/cms/bookings";
import { getTrip } from "@/lib/cms/catalogue";
import { emit } from "@/lib/crm/events";
import { syncLeadWithBookings } from "@/lib/crm/lead-sync";
import { paymentsFor } from "@/lib/crm/payments";
import { customerPaid, customerRefund, openCancelRequest } from "@/lib/crm/cancel-shared";
import { fetchPayment } from "@/lib/crm/razorpay";
import { policyFor, todayInIndia } from "@/lib/marketplace/checkout-shared";

/**
 * What Razorpay kept on this booking's online payments, GST on it included,
 * asked from Razorpay itself. A payment it can't be asked about counts as no
 * charge: the customer is never told a guess.
 */
const charges = new Map();
async function gatewayCharge(payments) {
  const ids = payments.filter((p) => p.amount > 0 && /^pay_/.test(p.reference ?? "")).map((p) => p.reference);
  const fees = await Promise.all(
    ids.map(async (id) => {
      if (charges.has(id)) return charges.get(id);
      try {
        const fee = Number((await fetchPayment(id))?.fee);
        if (!Number.isFinite(fee)) return 0;
        if (charges.size > 500) charges.clear();
        charges.set(id, fee / 100);
        return fee / 100;
      } catch (error) {
        console.error(`[cancel] charge on ${id} not known: ${error?.message ?? error}`);
        return 0;
      }
    })
  );
  return Math.round(fees.reduce((sum, fee) => sum + fee, 0) * 100) / 100;
}

const rupees = (n) => `₹${Number(n).toLocaleString("en-IN")}`;

// Two taps on a slow phone must not cancel, and tell everyone, twice.
const cancelling = new Set();

/** Group dates carry a policy. A custom trip follows the one on its quotation; older ones only say it in words. */
export async function cancelQuote(booking, { today = null } = {}) {
  // The day they asked is the day that counts, however long we take to answer.
  const asked = openCancelRequest(booking);
  today ??= todayInIndia(asked ? new Date(asked.requestedAt).getTime() : Date.now());
  const [payments, tour, quotation] = await Promise.all([
    paymentsFor(booking.id),
    booking.departureId && booking.tripSlug ? getTrip(booking.tripSlug, { includeUnpublished: true }) : null,
    booking.quotationId && !booking.departureId ? getRecord("quotations", booking.quotationId) : null,
  ]);
  const departure = tour?.departures.find((d) => d.id === booking.departureId) ?? null;
  return {
    ...customerRefund({
      payments,
      charge: await gatewayCharge(payments),
      policyId: departure ? policyFor(departure) : quotation?.content?.policy ?? null,
      start: departure?.start ?? booking.departureStart,
      today,
    }),
    departure,
    payments,
  };
}

/** The customer asks. The booking stands until the desk answers. */
export async function requestCancel(bookingId, { reason }) {
  const booking = await getRecord(BOOKINGS, bookingId);
  if (!booking) return { ok: false, message: "No such booking." };
  if (openCancelRequest(booking)) return { ok: true, already: true };
  const quote = await cancelQuote({ ...booking, cancellation: null });
  if (quote.days !== null && quote.days < 1) return { ok: false, message: "The trip is starting, so it can't be cancelled here. Call us." };
  await updateRecord(BOOKINGS, bookingId, {
    cancellation: { requestedAt: new Date().toISOString(), requestReason: reason, quoted: quote.refund },
    notes: [...(booking.notes ?? []), { body: `Customer asked to cancel: ${reason}`, at: new Date().toISOString() }],
  });
  const when = booking.departureLabel ?? booking.departureStart ?? "";
  await emit(
    "booking.cancel_requested",
    {
      customerName: booking.name,
      customerPhone: booking.phone,
      customerEmail: booking.email,
      reference: booking.reference,
      href: `/admin/bookings/${bookingId}#cancel`,
      summary: `${booking.tripTitle} · ${when} · “${reason}”`,
      customerMessage: `We have your request to cancel booking ${booking.reference} for ${booking.tripTitle}, ${when}. We will check it and reply. Your booking stays until then.`,
    },
    { bookingId, leadId: booking.leadId, ownerId: booking.salesOwnerId }
  );
  return { ok: true };
}

/** The desk says no. The booking goes on and the customer gets the note. */
export async function declineCancel(bookingId, { note, actor = null }) {
  const booking = await getRecord(BOOKINGS, bookingId);
  const asked = openCancelRequest(booking);
  if (!asked) return { ok: false, message: "There is no open request on this booking." };
  await updateRecord(BOOKINGS, bookingId, {
    cancellation: { ...asked, declinedAt: new Date().toISOString(), declineNote: note, declinedBy: actor?.name ?? null },
    notes: [...(booking.notes ?? []), { body: `Cancel request turned down: ${note}`, at: new Date().toISOString() }],
  });
  await emit(
    "booking.cancel_declined",
    {
      customerName: booking.name,
      customerPhone: booking.phone,
      customerEmail: booking.email,
      reference: booking.reference,
      summary: `${booking.tripTitle} · ${note}`,
      customerMessage: `About your request to cancel booking ${booking.reference} for ${booking.tripTitle}: ${note} Your booking stays as it is.`,
    },
    { bookingId, leadId: booking.leadId, ownerId: booking.salesOwnerId, actorId: actor?.id ?? null, actorName: actor?.name ?? null }
  );
  return { ok: true };
}

/**
 * Cancel a booking: seats back on sale, what is owed written down, everyone
 * told once. It never moves money itself: see lib/crm/refund.js.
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
    const money = sent > 0 ? `${rupees(sent)} refunded.${back > 0 ? ` ${rupees(back)} still to refund.` : ""}` : back > 0 ? `${rupees(back)} to refund.` : paid > 0 ? "No refund due." : "Nothing was paid.";

    const done = await setBookingStatus(bookingId, "cancelled", { note: [`${who}.`, reason, money].filter(Boolean).join(" ") });
    if (!done.ok) return done;
    await updateRecord(BOOKINGS, bookingId, {
      cancellation: { ...(openCancelRequest(booking) ?? {}), by, at, reason: reason || null, byName: actor?.name ?? null, keep: Math.round((paid - back) * 100) / 100, refund: Math.round((sent + back) * 100) / 100 },
    });

    await syncLeadWithBookings(booking.leadId, { actor });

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
            ? `We have sent back ${rupees(sent)}. Banks usually take 5 to 7 working days to show it.${back > 0 ? ` Another ${rupees(back)} will follow.` : ""}`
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
