import "server-only";

import { getRecord, listRecords, updateRecord } from "@/lib/cms/records";
import { BOOKINGS } from "@/lib/cms/bookings";
import { SEAT_HOLDS } from "@/lib/cms/seats";
import { PAYMENTS } from "@/lib/crm/payments";
import { requestStatus } from "@/lib/crm/payment-register";
import { fetchPaymentLink, fetchQrPayments } from "@/lib/crm/razorpay";
import { closeUnpaidCheckout } from "@/lib/marketplace/checkout";
import { handleRazorpayEvent } from "@/lib/crm/razorpay-webhook";

/**
 * Ask Razorpay, instead of only waiting to be told.
 *
 * On 23 December a real ₹1 link was paid and no webhook ever reached the
 * site, so the booking stayed unpaid. A payment must not depend on one
 * message arriving. Anything still waiting is looked up, and what was paid
 * goes through the webhook's own handler: same matching, same one row per
 * payment id, so a late webhook changes nothing.
 */

const DAY = 86_400_000;

async function recordLink(link, bookingId) {
  let recorded = 0;
  for (const paid of link?.payments ?? []) {
    if (!paid?.payment_id || (paid.status && paid.status !== "captured")) continue;
    const { body } = await handleRazorpayEvent({
      event: "payment_link.paid",
      payload: {
        payment: { entity: { id: paid.payment_id, amount: paid.amount, method: paid.method, notes: {} } },
        // The booking we stored the link on wins over anything in the notes.
        payment_link: { entity: { ...link, notes: { ...(link.notes ?? {}), bookingId } } },
      },
    });
    if (body.recorded) recorded += 1;
  }
  return recorded;
}

async function recordQr(qrId, bookingId, kind) {
  let recorded = 0;
  for (const payment of (await fetchQrPayments(qrId))?.items ?? []) {
    if (payment.status !== "captured") continue;
    const { body } = await handleRazorpayEvent({
      event: "qr_code.credited",
      payload: { payment: { entity: { ...payment, notes: {} } }, qr_code: { entity: { id: qrId, notes: { bookingId, kind } } } },
    });
    if (body.recorded) recorded += 1;
  }
  return recorded;
}

/** Look up every link and QR on a booking that isn't known to be paid. */
export async function checkBookingPayments(bookingId, { now = Date.now() } = {}) {
  const booking = await getRecord(BOOKINGS, bookingId);
  if (!booking) return { checked: 0, recorded: 0, failed: 0 };
  const payments = (await listRecords(PAYMENTS)).filter((p) => p.bookingId === bookingId);
  // One paid in its last minutes and only noticed after it ran out still counts.
  const open = (item) => {
    const status = requestStatus(item, payments, now);
    if (status === "paid") return false;
    return status === "waiting" || !item.expiresAt || now - new Date(item.expiresAt).getTime() < 3 * DAY;
  };
  const out = { checked: 0, recorded: 0, failed: 0 };
  const paid = new Set();
  for (const [field, look] of [
    ["paymentLinks", async (item) => {
      const link = await fetchPaymentLink(item.id);
      const n = await recordLink(link, bookingId);
      // Recorded earlier by a message that did not name the link: still paid.
      if (link?.status === "paid") paid.add(item.id);
      return n;
    }],
    ["paymentQrs", (item) => recordQr(item.id, bookingId, item.kind)],
  ]) {
    for (const item of (booking[field] ?? []).filter((i) => i?.id && open(i))) {
      out.checked += 1;
      try {
        const n = await look(item);
        out.recorded += n;
        if (n > 0) paid.add(item.id);
      } catch (error) {
        out.failed += 1;
        console.error(`[razorpay] could not check ${item.id}: ${error?.message ?? error}`);
      }
    }
  }
  if (paid.size) {
    const fresh = await getRecord(BOOKINGS, bookingId);
    const mark = (list) => (list ?? []).map((i) => (paid.has(i.id) ? { ...i, status: "paid", paidAt: new Date(now).toISOString() } : i));
    await updateRecord(BOOKINGS, bookingId, { paymentLinks: mark(fresh.paymentLinks), paymentQrs: mark(fresh.paymentQrs) });
  }
  return out;
}

// The ticket page refreshes every five seconds; Razorpay is asked less often.
const lastAsked = new Map();

/** A website checkout still waiting: settle it as soon as Razorpay has the money. */
export async function checkCheckout(hold, { now = Date.now(), everyMs = 9_000 } = {}) {
  if (!hold?.paymentLinkId || !hold.bookingId || hold.status === "converted") return { recorded: 0 };
  if (now - (lastAsked.get(hold.id) ?? 0) < everyMs) return { recorded: 0 };
  if (lastAsked.size > 500) lastAsked.clear();
  lastAsked.set(hold.id, now);
  const link = await fetchPaymentLink(hold.paymentLinkId);
  // `unpaid` only when Razorpay answered and shows no money at all, taken or
  // on its way: another check may be writing a payment down this very second.
  const unpaid = Boolean(link) && link.status !== "paid" && !(link.payments ?? []).length;
  return { recorded: await recordLink(link, hold.bookingId), unpaid };
}

/** The scheduled sweep: recent bookings with something open, and recent checkouts. */
export async function runPaymentCheck({ now = Date.now(), limit = 40 } = {}) {
  const out = { bookings: 0, checkouts: 0, unpaid: 0, recorded: 0, failed: 0 };
  const bookings = (await listRecords(BOOKINGS)).filter((b) =>
    [...(b.paymentLinks ?? []), ...(b.paymentQrs ?? [])].some((i) => i.status !== "paid" && now - new Date(i.sentAt ?? 0).getTime() < 33 * DAY)
  );
  for (const booking of bookings.slice(-limit)) {
    const r = await checkBookingPayments(booking.id, { now });
    out.bookings += 1;
    out.recorded += r.recorded;
    out.failed += r.failed;
  }
  const holds = ((await listRecords(SEAT_HOLDS)) ?? []).filter(
    (h) => h.kind === "checkout" && h.paymentLinkId && h.status !== "converted" && !h.late && now - new Date(h.expiresAt).getTime() < DAY
  );
  for (const hold of holds.slice(-limit)) {
    out.checkouts += 1;
    try {
      const found = await checkCheckout(hold, { now, everyMs: 0 });
      out.recorded += found.recorded;
      if (found.unpaid && (await closeUnpaidCheckout(hold, { now }))) out.unpaid += 1;
    } catch (error) {
      out.failed += 1;
      console.error(`[razorpay] could not check checkout ${hold.id}: ${error?.message ?? error}`);
    }
  }
  return out;
}
