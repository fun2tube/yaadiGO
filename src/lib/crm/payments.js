import "server-only";

import { createRecord, getRecord, listRecords, updateRecord } from "@/lib/cms/records";
import { BOOKINGS } from "@/lib/cms/bookings";
import { PAYMENT_METHODS, bookingHoldsSeats } from "@/lib/crm/schema";
import { syncLeadWithBookings } from "@/lib/crm/lead-sync";
import { emit } from "@/lib/crm/events";
import { defaultContent, dueWords, instalmentsAfter, paymentSchedule } from "@/lib/crm/quote-content";
import { SITE_URL } from "@/lib/site";

/**
 * Money in.
 *
 * Two rules, both learned the hard way in every agency that has ever run this
 * on a spreadsheet:
 *
 *   THE STAGE FOLLOWS THE LEDGER. Nobody should have to remember to move a
 *   booking to "paid" after recording the payment that paid it. A status the
 *   ledger already implies, but which a human must set, is a status that will
 *   be wrong by Friday.
 *
 *   REFUNDS ARE NEGATIVE. Stored as negative amounts so the ledger sums to the
 *   truth without the reader having to know which rows to subtract.
 */

export const PAYMENTS = "payments";

export async function paymentsFor(bookingId) {
  const rows = await listRecords(PAYMENTS);
  return rows
    .filter((p) => p.bookingId === bookingId)
    .sort((a, b) => String(b.receivedAt).localeCompare(String(a.receivedAt)));
}

/**
 * Record a payment and move the booking, atomically enough.
 *
 * The file store has no transactions, so the order matters: the payment is
 * written FIRST and the booking updated second. A crash between them leaves
 * money recorded against a booking whose running total is stale — visible and
 * repairable. The reverse would lose the payment entirely.
 */
export async function recordPayment({
  bookingId,
  amount,
  kind = "instalment",
  method,
  reference,
  note,
  receivedAt,
  actor,
  allowOverpayment = false,
  fromGateway = false,
  // Paid on the quotation's page, where the customer chose the amount. Less
  // than the advance is kept, but does not confirm the booking yet.
  ownAmount = false,
  // The customer hears about it in another message, not a receipt too.
  quiet = false,
}) {
  const booking = await getRecord(BOOKINGS, bookingId);
  if (!booking) return { error: "No such booking." };

  const value = Number(amount);
  if (!Number.isFinite(value) || value === 0) return { error: "Enter an amount." };
  if (!PAYMENT_METHODS.includes(method)) return { error: "Choose how it was paid." };

  const signed = kind === "refund" ? -Math.abs(value) : Math.abs(value);
  const collected = (booking.collected ?? 0) + signed;
  const total = booking.total ?? 0;

  // Warn, never block. Overpayments genuinely happen — currency rounding, a
  // customer settling two bookings in one transfer — and the system should not
  // be cleverer than the person holding the bank statement.
  if (!allowOverpayment && signed > 0 && collected > total) {
    return {
      needsConfirmation: true,
      message: `That takes the total collected to ₹${collected.toLocaleString(
        "en-IN"
      )} against a booking of ₹${total.toLocaleString("en-IN")}. Record it anyway?`,
    };
  }

  if (collected < 0) return { error: "That refund is more than has been collected." };

  // Money on a website seat request that nobody has confirmed would move it
  // straight to part-paid — a seat-holding stage — WITHOUT the trip lock that
  // checks the batch still has room (lib/cms/seats.js). That is how a batch
  // oversells. Confirming is the step that takes the seats, so it comes first.
  //
  // The gateway is the exception: money Razorpay has already taken is recorded
  // whatever state the booking is in (`fromGateway`), but the booking keeps its
  // status, so the seats still move only when the desk confirms.
  const unconfirmedSeats =
    signed > 0 &&
    Boolean(booking.departureId) &&
    !bookingHoldsSeats(booking.status) &&
    !["cancelled", "completed"].includes(booking.status);
  if (unconfirmedSeats && !fromGateway) {
    return {
      error:
        "Confirm this booking first — that holds the seats on the batch — then record the payment.",
      needsConfirmBooking: true,
    };
  }
  if (booking.status === "cancelled" && signed > 0 && !fromGateway) {
    return { error: "This booking is cancelled. Reopen it before taking money against it." };
  }

  const payment = await createRecord(PAYMENTS, {
    bookingId,
    leadId: booking.leadId ?? null,
    kind,
    amount: signed,
    method,
    reference: reference?.trim() || null,
    note: note?.trim() || null,
    receivedAt: receivedAt || new Date().toISOString(),
    recordedById: actor?.id ?? null,
    recordedByName: actor?.name ?? null,
  });

  // Never walk a booking backwards past work operations has already started.
  const settled = total > 0 && collected >= total;
  const short = ownAmount && signed > 0 && !settled && booking.status === "requested" && collected < (Number(booking.advance) || 0);
  const nextStage =
    ["in-progress", "completed", "cancelled"].includes(booking.status) || unconfirmedSeats || short
      ? booking.status
      : settled
        ? "paid"
        : collected > 0
          ? "part-paid"
          : // All of it went back and the booking stays on: nothing is paid now.
            signed < 0 && ["paid", "part-paid"].includes(booking.status)
            ? "confirmed"
            : booking.status;

  const updated = await updateRecord(BOOKINGS, bookingId, {
    collected,
    status: nextStage,
  });

  if (nextStage !== booking.status) await syncLeadWithBookings(booking.leadId, { actor });

  // A booking made from a quotation: say what is left, by when, and where.
  const quotation = booking.quotationId ? await getRecord("quotations", booking.quotationId) : null;
  const left = nextStage === "cancelled" ? 0 : Math.max(0, total - collected);
  const next = quotation && left > 0 ? instalmentsAfter(paymentSchedule(total, quotation.content?.paymentSchedule ?? defaultContent(quotation).paymentSchedule, booking.travellers), collected, booking.departureStart ?? quotation.startDate)[0] ?? null : null;
  const rupees = (n) => `₹${Number(n).toLocaleString("en-IN")}`;
  const where = quotation?.token ? `${SITE_URL}/q/${quotation.token}` : null;

  await emit(
    "payment.received",
    {
      customerName: booking.name,
      customerEmail: booking.email,
      customerPhone: booking.phone,
      kind,
      method,
      reference: payment.reference,
      bookingReference: booking.reference,
      // A YaadiGo coupon is recorded as a payment so the booking adds up, but
      // the customer paid nothing, so they get no receipt for it.
      quietForCustomer: quiet || method === "YaadiGo offer",
      tripTitle: booking.tripTitle ?? null,
      collected,
      outstanding: left,
      ...(booking.status === "requested" && nextStage !== "requested" && signed > 0 ? { confirmedNow: true } : {}),
      ...(short ? { toConfirm: booking.advance - collected } : {}),
      ...(quotation ? { quotationVersion: quotation.version, total, url: where, nextDue: next && !short ? { amount: next.amount, words: dueWords(next) } : null } : {}),
      summary: [
        `${kind === "refund" ? "Refund" : "Payment"} ${rupees(Math.abs(signed))} · ${method}`,
        ...(quotation && signed > 0
          ? [booking.tripTitle, short ? `${rupees(booking.advance - collected)} more confirms the booking` : null, settled ? "paid in full" : `${rupees(collected)} of ${rupees(total)} paid, ${rupees(left)} due`]
          : []),
        ...(booking.status === "cancelled" && signed > 0 ? ["This booking is cancelled: refund it or call them"] : []),
      ].filter(Boolean).join(" · "),
      customerMessage:
        kind === "refund"
          ? `A refund of ₹${Math.abs(signed).toLocaleString("en-IN")} has been processed.`
          : `We have received ₹${signed.toLocaleString("en-IN")} for ${booking.reference}. ${
              total - collected > 0
                ? short
                  ? `${rupees(booking.advance - collected)} more confirms your booking.${where ? ` Pay it here: ${where}` : ""}`
                  : `₹${(total - collected).toLocaleString("en-IN")} remains${next ? `, with ${rupees(next.amount)} due ${dueWords(next)}` : ""}.${where ? ` See it here: ${where}` : ""}`
                : "Your booking is now paid in full."
            }`,
    },
    {
      leadId: booking.leadId,
      bookingId,
      ownerId: booking.salesOwnerId,
      actorId: actor?.id ?? null,
      actorName: actor?.name ?? null,
      amount: signed,
    }
  );

  // Paid in full is what operations waits for — worth its own event so the
  // handover queue can surface it without polling the ledger.
  if (settled && booking.status !== "paid") {
    await emit(
      "booking.paid",
      {
        reference: booking.reference,
        customerName: booking.name,
        summary: `${booking.tripTitle} · paid in full`,
      },
      {
        leadId: booking.leadId,
        bookingId,
        ownerId: booking.salesOwnerId,
        amount: total,
      }
    );
  }

  return { payment, booking: updated };
}

export async function ledgerFor(bookingId) {
  const [booking, payments] = await Promise.all([
    getRecord(BOOKINGS, bookingId),
    paymentsFor(bookingId),
  ]);
  if (!booking) return null;

  const collected = payments.reduce((sum, p) => sum + p.amount, 0);

  return {
    booking,
    payments,
    collected,
    // A cancelled trip asks for nothing more.
    outstanding: booking.status === "cancelled" ? 0 : Math.max(0, (booking.total ?? 0) - collected),
    // Surfaced rather than silently corrected: if the running total on the
    // booking disagrees with the ledger, something wrote one without the
    // other and somebody should know.
    reconciles: collected === (booking.collected ?? 0),
  };
}
