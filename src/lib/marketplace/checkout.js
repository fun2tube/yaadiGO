import "server-only";

import crypto from "node:crypto";
import {
  createRecord,
  getRecord,
  listRecords,
  updateRecord,
} from "@/lib/cms/records";
import { getTrip } from "@/lib/cms/catalogue";
import {
  BOOKINGS,
  createBookingRequest,
  setBookingStatus,
} from "@/lib/cms/bookings";
import { sharingFor } from "@/lib/tours";
import { customerForEnquiry } from "@/lib/crm/customers";
import { SEAT_HOLDS, ensureDepartureRows, withTripLock } from "@/lib/cms/seats";
import { assignmentsForTrip, getAgent, logActivity } from "@/lib/partners/agents";
import { requireDb } from "@/db";
import { refusal } from "@/lib/inventory";
import { captureLead } from "@/lib/crm/leads";
import { emit } from "@/lib/crm/events";
import { createPaymentLink, razorpayConfigured, razorpayEnvConfigured, refundPayment } from "@/lib/crm/razorpay";
import { recordPayment } from "@/lib/crm/payments";
import { SITE_URL } from "@/lib/site";
import { currentVisitId, trackServerEvent, visitForBooking } from "@/lib/analytics/visit";
import { recordConversion } from "@/lib/analytics/conversions";
import { ensureReferralCode, priceWithCoupon } from "@/lib/offers";
import { DEAL_LABELS } from "@/lib/offers/shared";
import {
  CHECKOUT_MINUTES,
  UNPAID,
  checkContact,
  checkoutState,
  sellsOnline,
} from "@/lib/marketplace/checkout-shared";

/**
 * Online seat booking (see checkout-shared.js for the rules).
 *
 * The order matters and is the whole design:
 *
 *   1. Under the trip's lock: check the seats, write the booking (status
 *      "requested", so it takes no seats by itself) and a hold for
 *      CHECKOUT_MINUTES that does. Nobody else can take those seats now.
 *   2. Outside the lock: ask Razorpay for a payment link. A slow gateway must
 *      not keep every other buyer of this trip waiting on the lock.
 *   3. When the money arrives (webhook, or a test payment locally): turn the
 *      hold into the booking's seats in one locked step. Money that arrives
 *      after the window still takes seats if there are any; if the batch
 *      filled meanwhile, the booking says so and the desk is told.
 *
 * The ticket is found by a random token, never by the booking reference: a
 * reference like YG26-K3F9Q is short enough to guess, and the ticket page
 * shows a name and a phone number.
 */

const token = () => crypto.randomBytes(12).toString("base64url");
const ref = () => crypto.randomUUID().slice(0, 12);

/**
 * Pretend payments, for a laptop with no Razorpay test keys. Off unless asked
 * for, and refused wherever real keys are set or on the live site, so a
 * forgotten flag can never confirm a seat nobody paid for.
 */
export function testPaymentsOn() {
  return (
    process.env.YAADIGO_TEST_PAYMENTS === "1" &&
    !razorpayEnvConfigured() &&
    process.env.VERCEL_ENV !== "production" &&
    !String(process.env.SITE_URL ?? "").includes("yaadigo.com")
  );
}

export async function startCheckout(input = {}) {
  const checked = checkContact(input);
  if (checked.problems) return { problems: checked.problems };

  const travellers = Math.trunc(Number(input.travellers));
  if (!(travellers >= 1 && travellers <= 10))
    return { error: "Book between 1 and 10 seats at a time." };

  const tour = await getTrip(String(input.tripSlug ?? ""));
  const departure = tour?.departures.find((d) => d.id === input.departureId);
  if (!departure)
    return { error: "That date is no longer on sale. Pick another one." };
  if (!sellsOnline(departure))
    return {
      error: "This date is booked by request. Send a seat request instead.",
    };
  const own = !departure.agentId;
  if (
    own
      ? !sharingFor(tour, departure).some((s) => s.id === input.sharingId)
      : !(input.sharingId in (departure.prices ?? {})) || !departure.prices[input.sharingId]
  ) {
    return { error: "Pick a room sharing this date offers." };
  }
  const gateway = await razorpayConfigured();
  if (!gateway && !testPaymentsOn())
    return {
      error:
        "Online payment is not switched on yet. Send a seat request instead.",
    };

  // The booking amount covers YaadiGo's fee; the rest normally goes to the
  // agent directly. A traveller may pay it all here instead.
  const payInFull = input.payInFull === true;

  // One person, two open checkouts at most: enough to fix a wrong date, not
  // enough to keep a trip off sale from one phone.
  const open = ((await listRecords(SEAT_HOLDS)) ?? []).filter(
    (h) =>
      h.kind === "checkout" &&
      h.phone === checked.contact.phone &&
      h.status === "active" &&
      new Date(h.expiresAt).getTime() > Date.now(),
  );
  if (open.length >= 2)
    return {
      error:
        "You already have two bookings waiting for payment. Finish or wait for one first.",
    };

  // The commission this seat is sold at, kept on the hold so a later change
  // to the agent's rate never rewrites what was agreed for this booking.
  // YaadiGo's own batch has no agent and no fee.
  const assignment = own
    ? null
    : (await assignmentsForTrip(tour.slug)).find(
        (a) => a.agentId === departure.agentId && !a.endedAt,
      );
  if (!own && !assignment)
    return { error: "That date isn't taking online bookings right now." };

  // The discount (a typed code or an automatic deal) is worked out again
  // here: the browser's number is never trusted.
  let offer = null;
  {
    const priced = await priceWithCoupon({
      code: input.coupon,
      tripSlug: tour.slug,
      departureId: departure.id,
      sharingId: input.sharingId,
      pickupId: input.pickupId,
      travellers,
      phone: checked.contact.phone,
      payInFull,
    });
    if (priced.error) return { error: priced.error };
    if (priced.discount > 0) offer = { code: priced.code, discount: priced.discount };
  }

  // The booking's departures row must exist before the lock (see seats.js).
  await ensureDepartureRows(tour.slug);

  const result = await withTripLock(tour.slug, async ({ states, now }) => {
    const state = states.find((s) => s.id === departure.id);
    if (!state) return { error: "That date is no longer on sale." };
    const no = refusal(state, travellers);
    if (no) return { error: no };

    const booking = await createBookingRequest({
      tripSlug: tour.slug,
      departureId: departure.id,
      sharingId: input.sharingId,
      pickupId: input.pickupId,
      travellers,
      contact: checked.contact,
      source: "checkout",
      // Already inside the lock and already checked above.
      fromHold: true,
    });
    if (!booking) return { error: "That date is no longer on sale." };

    const hold = await createRecord(SEAT_HOLDS, {
      ref: ref(),
      kind: "checkout",
      token: token(),
      tripSlug: tour.slug,
      departureId: departure.id,
      agentId: departure.agentId ?? null,
      commissionBps: assignment?.commissionBps ?? null,
      commissionFixed: assignment?.commissionFixed ?? null,
      payInFull,
      seats: travellers,
      name: checked.contact.name,
      phone: checked.contact.phone,
      bookingId: booking.id,
      // Paid by YaadiGo out of its fee; recorded on the booking once paid.
      couponCode: offer?.code ?? null,
      discount: offer?.discount ?? 0,
      status: "active",
      createdAt: new Date(now).toISOString(),
      expiresAt: new Date(now + CHECKOUT_MINUTES * 60_000).toISOString(),
    });
    return { value: { booking, hold } };
  });
  if (!result.ok) return { error: result.message };

  const { booking, hold } = result.value;
  const ticketPath = `/trip/${hold.token}`;
  // Ties the booking to the visit (and its ad or search source) for the funnel.
  const visitId = await currentVisitId();
  await trackServerEvent(visitId, "checkout_started", {
    bookingId: booking.id,
    trip: tour.slug,
    travellers,
  });
  if (offer) await trackServerEvent(visitId, "coupon_applied", { code: offer.code, discount: offer.discount, trip: tour.slug });

  if (!gateway && testPaymentsOn()) {
    await updateRecord(SEAT_HOLDS, hold.id, {
      payUrl: `${ticketPath}?pay=test`,
    });
    return { token: hold.token, payUrl: `${ticketPath}?pay=test` };
  }

  const made = await createPaymentLink({
    booking,
    amount: (payInFull ? booking.total : booking.advance) - (hold.discount ?? 0),
    kind: "advance",
    description: `${booking.tripTitle}, ${booking.departureLabel}: ${payInFull ? "full price" : "booking amount"} for ${travellers}${hold.couponCode ? `, code ${hold.couponCode}` : ""}`,
    expiresInMinutes: CHECKOUT_MINUTES + 1,
    callbackUrl: `${SITE_URL}${ticketPath}`,
    notes: { checkoutToken: hold.token },
  });
  if (made.error) {
    // No link, no payment: give the seats straight back rather than keep
    // them off sale for fifteen minutes for a checkout that cannot finish.
    await withTripLock(tour.slug, async () => {
      await updateRecord(SEAT_HOLDS, hold.id, {
        status: "released",
        releasedAt: new Date().toISOString(),
      });
      return {};
    });
    console.error("[checkout] payment link failed", made.error);
    return {
      error: "Payment could not be started just now. Try again in a minute.",
    };
  }
  await updateRecord(SEAT_HOLDS, hold.id, {
    payUrl: made.link.url,
    paymentLinkId: made.link.id,
  });
  return { token: hold.token, payUrl: made.link.url };
}

async function holdByToken(value) {
  if (!value || typeof value !== "string" || value.length < 12) return null;
  const holds = (await listRecords(SEAT_HOLDS)) ?? [];
  return holds.find((h) => h.kind === "checkout" && h.token === value) ?? null;
}

/** Everything the ticket page shows, or null for an unknown token. */
export async function getTicket(value, now = Date.now()) {
  const hold = await holdByToken(value);
  if (!hold) return null;
  const booking = await getRecord(BOOKINGS, hold.bookingId);
  if (!booking) return null;
  const tour = await getTrip(hold.tripSlug);
  const departure =
    tour?.departures.find((d) => d.id === hold.departureId) ?? null;
  return {
    hold,
    booking,
    tour,
    departure,
    state: checkoutState({ hold, booking, now }),
  };
}

/**
 * Find a ticket from the booking code and the phone number together, for
 * "My trips". Both have to match: the code alone is guessable.
 */
export async function findTicket({ reference, phone }) {
  const code = String(reference ?? "")
    .trim()
    .toUpperCase();
  const digits = String(phone ?? "")
    .replace(/\D/g, "")
    .slice(-10);
  if (!code || digits.length !== 10) return null;
  const holds = (await listRecords(SEAT_HOLDS)) ?? [];
  for (const hold of holds) {
    if (hold.kind !== "checkout" || hold.phone !== digits) continue;
    const booking = await getRecord(BOOKINGS, hold.bookingId);
    if (booking?.reference?.toUpperCase() === code) return hold.token;
  }
  return null;
}

/**
 * The money for a checkout has been recorded; give the traveller their seats.
 * Safe to call more than once.
 */
export async function settleCheckout(bookingId, { paymentId = null, amountPaise = null } = {}) {
  const holds = (await listRecords(SEAT_HOLDS)) ?? [];
  const hold = holds.find(
    (h) => h.kind === "checkout" && h.bookingId === bookingId,
  );
  if (!hold) return { skipped: true };
  if (hold.status === "converted") return { ok: true, already: true };

  const booking = await getRecord(BOOKINGS, bookingId);
  if (!booking) return { error: "No such booking." };
  // A coupon's discount counts as paid (YaadiGo pays it, recorded below).
  const offerDue = hold.discount > 0 && !hold.offerRecordedAt ? hold.discount : 0;
  const paidStatus =
    (booking.collected ?? 0) + offerDue >= (booking.total ?? 0) ? "paid" : "part-paid";

  const stillHeld =
    hold.status === "active" && new Date(hold.expiresAt).getTime() > Date.now();
  if (stillHeld) {
    const result = await withTripLock(hold.tripSlug, async () => {
      // One step: the hold stops counting as the booking starts to, so the
      // seats are never free in between.
      await updateRecord(SEAT_HOLDS, hold.id, {
        status: "converted",
        convertedAt: new Date().toISOString(),
      });
      await updateRecord(BOOKINGS, bookingId, {
        status: paidStatus,
        seatsHeld: Number(booking.travellers) || 0,
      });
      return {};
    });
    if (!result.ok) return { error: result.message };
  } else {
    // Paid after the window. Take the seats if the batch still has them.
    const taken = await setBookingStatus(bookingId, "confirmed", {
      note: "Paid online after the 15-minute window.",
    });
    if (!taken.ok) {
      // The batch filled while they paid. Give the money straight back unless
      // the setting turns that off; if the refund can't go, the desk decides.
      const refunded = await refundLatePayment(booking, { paymentId, amountPaise, why: taken.message });
      if (refunded.ok) {
        await updateRecord(SEAT_HOLDS, hold.id, { status: "released", releasedAt: new Date().toISOString(), releasedByName: "Auto refund", late: true });
        return { ok: false, refunded: true };
      }
      await updateRecord(BOOKINGS, bookingId, {
        notes: [
          ...(booking.notes ?? []),
          {
            body: `Paid online after the payment window, and the batch had filled (${taken.message}). ${refunded.reason} Offer another date or refund the booking amount.`,
            at: new Date().toISOString(),
          },
        ],
      });
      await emit("booking.paid_without_seats", {
        bookingId,
        reference: booking.reference,
        tripTitle: booking.tripTitle,
      });
      return { ok: false, review: true };
    }
    await updateRecord(SEAT_HOLDS, hold.id, {
      status: "converted",
      convertedAt: new Date().toISOString(),
      late: true,
    });
  }

  // Only now, with the seats taken: a refunded late payment never carries
  // YaadiGo's discount into a cancelled booking.
  if (offerDue) {
    const offered = await recordPayment({
      bookingId,
      amount: offerDue,
      kind: "advance",
      method: "YaadiGo offer",
      reference: `offer_${hold.couponCode}`,
      note: `${DEAL_LABELS[hold.couponCode] ?? `Code ${hold.couponCode}`}: discount paid by YaadiGo out of its fee.`,
      actor: null,
      allowOverpayment: true,
      fromGateway: true,
    });
    if (offered.error) console.error(`[checkout] offer on ${bookingId} not recorded — ${offered.error}`);
    else {
      await updateRecord(SEAT_HOLDS, hold.id, { offerRecordedAt: new Date().toISOString() });
      const now = await getRecord(BOOKINGS, bookingId);
      if (now?.status === "part-paid" && (now.collected ?? 0) >= (now.total ?? 0)) await updateRecord(BOOKINGS, bookingId, { status: "paid" });
    }
  }

  // A person who booked is a customer, not a lead to chase: no lead is made.
  try {
    const customer = await customerForEnquiry({ name: booking.name, phone: booking.phone, email: booking.email, source: "checkout" });
    if (customer) await updateRecord(BOOKINGS, bookingId, { customerId: customer.id });
  } catch (error) {
    console.error(`[checkout] ${bookingId} not linked to a customer: ${error?.message ?? error}`);
  }

  // The traveller's own invite code, when "Invite a friend" is switched on.
  await ensureReferralCode({ bookingId, phone: booking.phone }).catch((e) => console.error(`[checkout] invite code for ${bookingId}: ${e.message}`));

  const paidVisit = await visitForBooking(bookingId);
  await trackServerEvent(paidVisit, "booking_paid", {
    bookingId,
    trip: hold.tripSlug,
    value: Math.round((amountPaise ?? 0) / 100) || booking.collected || 0,
    currency: "INR",
  });
  await recordConversion({
    kind: "purchase",
    ref: bookingId,
    visitId: paidVisit,
    path: `/group-tours/${hold.tripSlug}`,
    phone: booking.phone,
    email: booking.email,
    value: Math.round((amountPaise ?? 0) / 100) || booking.collected || 0,
  });


  const agent = await getAgent(hold.agentId);
  const when = booking.departureLabel ?? booking.departureStart ?? "";
  if (agent) {
    await logActivity(requireDb(), agent.id, "booking.new", {
      tripSlug: hold.tripSlug,
      note: `${booking.tripTitle}, ${when}: ${booking.name}, ${booking.travellers} travelling (${booking.reference})`,
    }).catch((error) => console.error("[checkout] activity not logged", error));
  }
  const balance = Math.max(0, (booking.total ?? 0) - (booking.collected ?? 0));
  await emit(
    "booking.confirmed",
    {
      agentId: hold.agentId,
      customerName: booking.name,
      customerPhone: booking.phone,
      customerEmail: booking.email,
      reference: booking.reference,
      url: `${SITE_URL}/trip/${hold.token}`,
      summary: `${booking.tripTitle} · ${when} · ${booking.travellers} travelling · paid online`,
      customerMessage: [
        `Your seats are booked: ${booking.tripTitle}, ${when}. Booking ${booking.reference}.`,
        agent ? `${agent.businessName} runs this trip and will call you before it leaves.` : null,
        balance > 0
          ? agent
            ? `Balance ₹${balance.toLocaleString("en-IN")}, paid to ${agent.businessName} before the trip.`
            : `Balance ₹${balance.toLocaleString("en-IN")}, due before the trip. We will send you a payment link.`
          : `Paid in full.`,
        `Your ticket: ${SITE_URL}/trip/${hold.token}`,
      ]
        .filter(Boolean)
        .join(" "),
      agentMessage: `New booking on ${booking.tripTitle}, ${when}: ${booking.name}, ${booking.travellers} travelling, booking ${booking.reference}. ${
        balance > 0 ? `They pay you the balance of ₹${balance.toLocaleString("en-IN")} directly.` : "Paid in full to YaadiGo; your share comes before the trip."
      } Please call them before the trip.`,
    },
    { bookingId, amount: booking.collected ?? null },
  );
  return { ok: true };
}

/** Local only: record a pretend payment for a checkout and settle it. */
export async function payForTest(value) {
  if (!testPaymentsOn()) return { error: "Test payments are off." };
  const hold = await holdByToken(value);
  if (!hold) return { error: "No such booking." };
  const booking = await getRecord(BOOKINGS, hold.bookingId);
  if (!booking) return { error: "No such booking." };
  if ((booking.collected ?? 0) <= 0) {
    const paid = await recordPayment({
      bookingId: booking.id,
      amount: (hold.payInFull ? booking.total : booking.advance) - (hold.discount ?? 0),
      kind: "advance",
      method: "UPI",
      reference: `test_${hold.token.slice(0, 8)}`,
      note: "Test payment on a local copy. No money moved.",
      actor: null,
      allowOverpayment: true,
      fromGateway: true,
    });
    if (paid.error) return { error: paid.error };
  }
  return settleCheckout(booking.id);
}

/**
 * Setting MARKETPLACE_AUTO_REFUND: "0" sends late payments with no seat to
 * the desk instead of refunding them. On by default, as agreed in the
 * technical plan (15 Dec 2026).
 */
/** @param {Record<string, string | undefined>} [source] */
export function autoRefundOn(source = process.env) {
  return String(source.MARKETPLACE_AUTO_REFUND ?? "1") !== "0";
}

/**
 * Refund a gateway payment that arrived after its seats were gone, record the
 * refund against the booking (which posts it to the journal), and cancel the
 * booking. Returns { ok } or { reason } for the desk's note.
 */
/**
 * @param {any} booking
 * @param {{ paymentId?: string, amountPaise: number, why?: string }} late
 * @param {{ refund?: (...args: any[]) => Promise<any>, source?: Record<string, string | undefined> }} [deps]
 */
export async function refundLatePayment(booking, { paymentId, amountPaise, why }, { refund = refundPayment, source = process.env } = {}) {
  if (!autoRefundOn(source)) return { reason: "Automatic refunds are off." };
  if (!paymentId || !amountPaise) return { reason: "The payment id wasn't passed on, so it wasn't refunded automatically." };
  const marker = `Refund of ${paymentId}`;
  if ((booking.notes ?? []).some((n) => String(n.body ?? "").startsWith(marker))) return { ok: true, already: true };

  const result = await refund({
    paymentId,
    amountPaise,
    receipt: booking.reference,
    notes: { bookingId: booking.id, reason: "batch full" },
  });
  if (result.error || !result.refund?.id) return { reason: `The automatic refund failed (${result.error ?? "no refund id"}).` };

  // The refund.processed webhook may have recorded this refund id first; the
  // unique index then refuses the second row, which is the right outcome.
  const recorded = await recordPayment({
    bookingId: booking.id,
    amount: Number(amountPaise) / 100,
    kind: "refund",
    method: "Payment link",
    reference: result.refund.id,
    note: `${marker}: the batch filled before the payment arrived.`,
    actor: null,
    fromGateway: true,
  }).catch((error) => {
    if (error?.code === "23505" || error?.cause?.code === "23505") return { already: true };
    throw error;
  });
  if (recorded.error) console.error(`[checkout] refund ${result.refund.id} sent but not recorded — ${recorded.error}`);

  await updateRecord(BOOKINGS, booking.id, {
    status: "cancelled",
    seatsHeld: 0,
    notes: [
      ...(booking.notes ?? []),
      {
        body: `${marker} (${result.refund.id}, ₹${(Number(amountPaise) / 100).toLocaleString("en-IN")}): paid after the payment window and the batch had filled (${why}). Refunded automatically.`,
        at: new Date().toISOString(),
      },
    ],
  });
  await emit("booking.refunded_batch_full", {
    bookingId: booking.id,
    reference: booking.reference,
    tripTitle: booking.tripTitle,
  }).catch((error) => console.error("[checkout] refund not announced", error));
  return { ok: true };
}

/** Long enough for the payment link to have run out and Razorpay to have been asked again. */
const ABANDONED_AFTER_MS = 20 * 60_000;

/**
 * Checkouts nobody paid. The person picked a trip and typed their number, so
 * they become a lead to call; the unfinished booking is closed, so the board
 * shows only real ones. Called after Razorpay was asked, never before.
 */
export async function closeUnpaidCheckout(hold, { now = Date.now() } = {}) {
  if (hold?.kind !== "checkout" || hold.status !== "active") return false;
  if (now - new Date(hold.expiresAt).getTime() < ABANDONED_AFTER_MS) return false;
  // Under the trip's lock and read again there: only one check closes it, and
  // never a booking that was paid a moment ago.
  let booking = null;
  const closed = await withTripLock(hold.tripSlug, async () => {
    const [fresh, current] = await Promise.all([getRecord(SEAT_HOLDS, hold.id), getRecord(BOOKINGS, hold.bookingId)]);
    if (fresh?.status !== "active" || current?.status !== "requested" || (current.collected ?? 0) > 0) return {};
    await updateRecord(SEAT_HOLDS, hold.id, { status: "released", releasedAt: new Date(now).toISOString(), releasedByName: UNPAID });
    await updateRecord(BOOKINGS, current.id, {
      status: "cancelled",
      seatsHeld: 0,
      notes: [...(current.notes ?? []), { body: "Not paid online within the time. Closed automatically.", at: new Date(now).toISOString() }],
    });
    booking = current;
    return {};
  });
  if (!closed.ok || !booking) return false;

  // They tried again and paid: a customer already, not a lead.
  const samePerson = ((await listRecords(BOOKINGS)) ?? []).some(
    (b) => b.id !== booking.id && b.phone === booking.phone && b.tripSlug === booking.tripSlug && (b.collected ?? 0) > 0 && String(b.createdAt) >= String(booking.createdAt)
  );
  let lead = null;
  if (!samePerson) {
    lead = await captureLead(
      {
        name: booking.name,
        phone: booking.phone,
        email: booking.email,
        source: "unpaid-checkout",
        destination: booking.tripTitle,
        dates: booking.departureLabel,
        groupSize: booking.travellers,
        message: `Started booking online and did not pay ₹${Number((hold.payInFull ? booking.total : booking.advance) ?? 0).toLocaleString("en-IN")}. Call and help them finish.`,
        receivedAt: new Date(now).toISOString(),
      },
      { quietForCustomer: true }
    );
  }
  if (lead) await updateRecord(BOOKINGS, booking.id, { leadId: lead.id });
  return true;
}
