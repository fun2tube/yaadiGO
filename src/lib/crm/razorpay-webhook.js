import "server-only";

import { getRecord, listRecords, updateRecord } from "@/lib/cms/records";
import { BOOKINGS } from "@/lib/cms/bookings";
import { PAYMENTS, paymentsFor, recordPayment } from "@/lib/crm/payments";
import { emit } from "@/lib/crm/events";
import { cancelBooking } from "@/lib/crm/cancel";
import { customerPaid } from "@/lib/crm/cancel-shared";
import { toRupees, methodFromRazorpay } from "@/lib/crm/razorpay";
import { settleCheckout } from "@/lib/marketplace/checkout";

/**
 * What a verified Razorpay event does to our records.
 *
 * The route (app/api/webhooks/razorpay) checks the signature and parses the
 * body; everything after that lives here so it can be tested without HTTP.
 *
 * Every handler is safe to receive twice, because Razorpay re-delivers by
 * design:
 *
 *   money in   payment_link.paid, payment.captured, qr_code.credited
 *              → one ledger row per Razorpay payment id (pay_…)
 *   refund     refund.processed → one negative ledger row per refund id (rfnd_…)
 *   failed     payment.failed → noted on the booking once per payment id; the
 *              booking keeps its status, because the customer can simply pay again
 *   expired    payment_link.expired / qr_code.closed → the link or QR on the
 *              booking is marked so the desk can send a fresh one
 *
 * The booking is only ever found from `notes.bookingId`, which we set when we
 * made the link or QR and the customer cannot edit. A refund can also be
 * matched through the payment it refunds, which is already in our ledger.
 *
 * Returns { status, body } for the route to send. 200 for anything we have
 * understood, including "ignored" and "already done", so Razorpay stops
 * retrying; the caller turns a thrown error into a 500, the one useful retry.
 */

const MONEY_IN = new Set(["payment_link.paid", "payment.captured", "qr_code.credited"]);

const ok = (body) => ({ status: 200, body: { ok: true, ...body } });

/** Postgres "unique_violation", wherever the driver put the code. */
export function isUniqueViolation(error) {
  return error?.code === "23505" || error?.cause?.code === "23505";
}

async function ledgerRowFor(reference) {
  const rows = await listRecords(PAYMENTS);
  return rows.find((row) => row.reference === reference) ?? null;
}

export async function handleRazorpayEvent(event) {
  const type = event?.event;
  if (MONEY_IN.has(type)) return moneyIn(type, event);
  if (type === "refund.processed") return refundProcessed(event);
  if (type === "payment.failed") return paymentFailed(event);
  if (type === "payment_link.expired") return markOnBooking(event?.payload?.payment_link?.entity, "paymentLinks", "expired");
  if (type === "qr_code.closed") return markOnBooking(event?.payload?.qr_code?.entity, "paymentQrs", "closed");
  return ok({ ignored: type ?? "unknown" });
}

async function moneyIn(type, event) {
  const payment = event?.payload?.payment?.entity ?? null;
  const link = event?.payload?.payment_link?.entity ?? null;
  const qr = event?.payload?.qr_code?.entity ?? null;

  if (!payment?.id) {
    console.error("[razorpay] verified webhook carried no payment entity", type);
    return ok({ ignored: "no payment entity" });
  }

  // A QR payment's own notes are usually empty; the QR's carry the booking.
  const notes = { ...(qr?.notes ?? {}), ...(link?.notes ?? {}), ...(payment.notes ?? {}) };
  const bookingId = notes.bookingId;
  if (!bookingId) {
    console.error(`[razorpay] payment ${payment.id} has no bookingId in notes — not recorded`);
    return ok({ ignored: "no bookingId" });
  }

  const settle = () => settleCheckout(bookingId, { paymentId: payment.id, amountPaise: payment.amount });

  try {
    if (await ledgerRowFor(payment.id)) {
      // A re-delivery may be the retry after settling failed; settling twice is harmless.
      if (notes.checkoutToken) await settle();
      return ok({ duplicate: payment.id });
    }

    const via = link?.short_url ? ` · ${link.short_url}` : qr?.id ? ` · QR ${qr.id}` : "";
    const result = await recordPayment({
      bookingId,
      amount: toRupees(payment.amount),
      kind: notes.kind === "balance" || notes.kind === "instalment" ? notes.kind : "advance",
      method: methodFromRazorpay(payment.method),
      reference: payment.id,
      note: `Razorpay ${type}${via}`,
      // Nobody on the team did this, the customer did.
      actor: null,
      // The bank has the money; the ledger must agree with it even if it is
      // more than expected or the booking is not confirmed yet.
      allowOverpayment: true,
      fromGateway: true,
      ownAmount: Boolean(notes.quotationId),
    });

    if (result.error) {
      console.error(`[razorpay] could not record payment ${payment.id} — ${result.error}`);
      // 200: a retry would hit the same validation error forever.
      return ok({ recorded: false, reason: result.error });
    }

    if (notes.checkoutToken) {
      const settled = await settle();
      if (settled?.error) console.error(`[razorpay] checkout ${bookingId} not settled — ${settled.error}`);
    }

    console.info(`[razorpay] recorded ${payment.id} — ₹${toRupees(payment.amount).toLocaleString("en-IN")} on booking ${bookingId}`);
    return ok({ recorded: true });
  } catch (error) {
    // Two deliveries raced past the check; the unique index refused the second.
    if (isUniqueViolation(error)) {
      if (notes.checkoutToken) await settle().catch(() => {});
      return ok({ duplicate: payment.id });
    }
    throw error;
  }
}

async function refundProcessed(event) {
  const refund = event?.payload?.refund?.entity ?? null;
  const payment = event?.payload?.payment?.entity ?? null;
  if (!refund?.id || !refund.amount) return ok({ ignored: "no refund entity" });

  try {
    // Recorded already: by an earlier delivery, or by our own automatic
    // refund (checkout.js refundLatePayment), which uses the same refund id.
    if (await ledgerRowFor(refund.id)) return ok({ duplicate: refund.id });

    const paymentId = refund.payment_id ?? payment?.id ?? null;
    const original = paymentId ? await ledgerRowFor(paymentId) : null;
    const bookingId = refund.notes?.bookingId ?? payment?.notes?.bookingId ?? original?.bookingId ?? null;
    if (!bookingId) {
      console.error(`[razorpay] refund ${refund.id} matches no booking — not recorded`);
      return ok({ ignored: "no bookingId" });
    }

    const result = await recordPayment({
      bookingId,
      amount: toRupees(refund.amount),
      kind: "refund",
      method: original?.method ?? methodFromRazorpay(payment?.method),
      reference: refund.id,
      note: `Razorpay refund of ${paymentId ?? "a payment"}`,
      actor: null,
      fromGateway: true,
    });
    if (result.error) {
      console.error(`[razorpay] could not record refund ${refund.id} — ${result.error}`);
      return ok({ recorded: false, reason: result.error });
    }
    // Everything sent back from Razorpay's own dashboard: the trip is off. A
    // part refund there could be a price correction, so it cancels nothing.
    if (customerPaid(await paymentsFor(bookingId)) === 0) {
      await cancelBooking(bookingId, { by: "customer", sent: toRupees(refund.amount), reason: "Refunded in full from Razorpay." }).catch((error) =>
        console.error(`[razorpay] ${bookingId} refunded in full but not cancelled: ${error?.message ?? error}`)
      );
    }
    return ok({ recorded: true });
  } catch (error) {
    if (isUniqueViolation(error)) return ok({ duplicate: refund.id });
    throw error;
  }
}

async function paymentFailed(event) {
  const payment = event?.payload?.payment?.entity ?? null;
  const bookingId = payment?.notes?.bookingId;
  if (!payment?.id || !bookingId) return ok({ ignored: "no bookingId" });

  const booking = await getRecord(BOOKINGS, bookingId);
  if (!booking) return ok({ ignored: "no such booking" });

  const attempts = booking.paymentAttempts ?? [];
  if (attempts.some((a) => a.paymentId === payment.id)) return ok({ duplicate: payment.id });

  // Only a note. The status, seats and any open link stay as they are: a
  // failed UPI attempt is usually followed by a second one that works.
  await updateRecord(BOOKINGS, bookingId, {
    paymentAttempts: [
      ...attempts,
      {
        paymentId: payment.id,
        status: "failed",
        amount: toRupees(payment.amount ?? 0),
        method: methodFromRazorpay(payment.method),
        reason: String(payment.error_description ?? payment.error_reason ?? "Payment failed").slice(0, 200),
        at: new Date().toISOString(),
      },
    ],
  });
  // On a quotation nobody may be on the phone with them, so the salesperson is
  // told. Once for a run of tries: a second go a minute later usually works.
  const lately = attempts.some((a) => Date.now() - new Date(a.at).getTime() < 30 * 60_000);
  if (booking.quotationId && booking.source === "quotation" && !lately) {
    await emit(
      "payment.failed",
      {
        customerName: booking.name,
        reference: booking.reference,
        // They saw it fail on Razorpay's own page a second ago.
        quietForCustomer: true,
        summary: `₹${toRupees(payment.amount ?? 0).toLocaleString("en-IN")} by ${methodFromRazorpay(payment.method)} didn't go through · they can try again on the same link`,
      },
      { bookingId, leadId: booking.leadId, quotationId: booking.quotationId, ownerId: booking.salesOwnerId, amount: toRupees(payment.amount ?? 0) }
    );
  }
  return ok({ noted: payment.id });
}

/** Mark a payment link or QR on its booking as expired/closed, once. */
async function markOnBooking(entity, field, status) {
  const bookingId = entity?.notes?.bookingId;
  if (!entity?.id || !bookingId) return ok({ ignored: "no bookingId" });

  const booking = await getRecord(BOOKINGS, bookingId);
  if (!booking) return ok({ ignored: "no such booking" });

  const list = booking[field] ?? [];
  const index = list.findIndex((item) => item.id === entity.id);
  // A checkout link is tracked by the checkout, not on the booking.
  if (index === -1) return ok({ ignored: "not on the booking" });
  if (list[index].status === status || list[index].status === "paid") return ok({ duplicate: entity.id });

  // A single-use QR closes itself once paid; that is not an expiry.
  const closedBy = entity.close_reason ?? null;
  const next = closedBy === "paid" ? "paid" : status;

  const updated = [...list];
  updated[index] = { ...list[index], status: next, [`${next}At`]: new Date().toISOString(), ...(closedBy ? { closeReason: closedBy } : {}) };
  await updateRecord(BOOKINGS, bookingId, { [field]: updated });
  return ok({ marked: next });
}
