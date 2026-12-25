import "server-only";

import { getRecord, updateRecord } from "@/lib/cms/records";
import { BOOKINGS } from "@/lib/cms/bookings";
import { getTrip } from "@/lib/cms/catalogue";
import { QUOTATIONS, decide, getByToken, getQuotation, listQuotations } from "@/lib/crm/quotations";
import { advanceForQuotation, bookingForQuotation, convertQuotationToBooking, openBookingForLead } from "@/lib/crm/convert";
import { defaultContent, dueWords, instalmentsAfter, paymentSchedule, withAdvance } from "@/lib/crm/quote-content";
import { paymentsFor } from "@/lib/crm/payments";
import { requestStatus } from "@/lib/crm/payment-register";
import { cancelPaymentLink, createPaymentLink, razorpayConfigured } from "@/lib/crm/razorpay";
import { checkBookingPayments } from "@/lib/crm/razorpay-check";
import { syncLeadWithBookings } from "@/lib/crm/lead-sync";
import { oneAtATime } from "@/lib/crm/one-at-a-time";
import { bookingHoldsSeats, money } from "@/lib/crm/schema";
import { CONTACT, SITE_URL } from "@/lib/site";

/**
 * Paying on the quotation's own link.
 *
 * Pankaj, 25 Dec 2026: "it can be done with quotation link also with the
 * payment option where we can take the initial payment to confirm the
 * booking", and the link in the quotation is free: "they can add any amount
 * and pay". The customer approves and pays on one page, with no second link
 * for the desk to make, type and send.
 *
 * What keeps the money right:
 *
 *   THE SERVER DECIDES WHAT IS ALLOWED. The customer types an amount; it has
 *   to be whole rupees and no more than is still owed on our own ledger. The
 *   page also says how much it believed was paid, and if somebody paid in the
 *   meantime they are told, not charged a second time.
 *
 *   ONE OPEN LINK FROM THE PAGE. A second tap, or a second person paying the
 *   same amount, gets the same Razorpay link, and Razorpay takes one payment
 *   on it. A link for another amount is switched off before a new one is made.
 *
 *   ONLY RAZORPAY'S WORD COUNTS. Coming back from the payment page proves
 *   nothing. The booking moves when the signed message, or our own look at
 *   Razorpay, says the money is there, and it is confirmed once what they
 *   paid reaches the advance.
 */

const lockFor = (quotation) => `trip:${quotation.leadId ?? quotation.id}`;
const LASTS_DAYS = 7;

export const scheduleOf = (quotation) => paymentSchedule(quotation.total, quotation.content?.paymentSchedule ?? defaultContent(quotation).paymentSchedule, quotation.travellers);

const waiting = (booking, payments, now = Date.now()) =>
  (booking?.paymentLinks ?? []).filter((l) => l?.id && l.url && requestStatus(l, payments, now) === "waiting");

/** A batch an agent runs. YaadiGo only takes its booking amount there, never half the trip. */
async function runByPartner(booking) {
  if (!booking?.departureId || !booking.tripSlug) return false;
  const tour = await getTrip(booking.tripSlug, { includeUnpublished: true }).catch(() => null);
  return Boolean(tour?.departures?.find((d) => d.id === booking.departureId)?.agentId);
}

const CONFIRMED = ["confirmed", "part-paid", "paid", "in-progress", "completed"];

/**
 * Where the money stands on one quotation, for the customer's page, the
 * desk's page and the payment itself, so the three can never disagree.
 *
 * `why` is null when they can pay on the page this minute. Otherwise it says
 * what stands in the way.
 */
export async function moneyOn(quotation) {
  const booking =
    (quotation.status === "approved" ? await bookingForQuotation(quotation.id) : null) ??
    (["sent", "approved"].includes(quotation.status) ? await openBookingForLead(quotation.leadId) : null);
  const payments = booking ? await paymentsFor(booking.id) : [];
  const collected = payments.reduce((sum, p) => sum + p.amount, 0);
  const total = Number(quotation.total) || 0;
  const advance = advanceForQuotation(quotation);
  const cancelled = booking?.status === "cancelled";
  const due = cancelled ? 0 : Math.max(0, total - collected);
  const toConfirm = Math.min(due, Math.max(0, advance - collected));

  const state = {
    booking,
    payments,
    collected,
    total,
    advance,
    due,
    // Still short of the advance by this much. The box on the page starts here.
    toConfirm,
    suggest: toConfirm || due,
    confirmed: quotation.status === "approved" && CONFIRMED.includes(booking?.status),
    // What is left once the advance is in, and by when.
    later: cancelled ? [] : instalmentsAfter(scheduleOf(quotation), Math.max(collected, advance), booking?.departureStart ?? quotation.startDate),
    open: waiting(booking, payments),
    why: null,
  };

  if (!["sent", "approved"].includes(quotation.status)) return { ...state, why: quotation.status };
  if (cancelled) return { ...state, why: "cancelled" };
  if (quotation.status === "approved") {
    const newer = (await listQuotations({ leadId: quotation.leadId })).find((q) => q.version > quotation.version && q.status === "sent");
    if (newer) return { ...state, why: "newer", newer };
  }
  if (due <= 0) return { ...state, why: "paid" };
  if (await runByPartner(booking)) return { ...state, why: "partner" };
  // Confirming is what holds the seats. Nobody pays for one that may be gone.
  if (booking?.departureId && !bookingHoldsSeats(booking.status)) return { ...state, why: "seats" };
  if (!(await razorpayConfigured())) return { ...state, why: "offline" };
  return state;
}

/** What a customer reads when the page and our records no longer agree. */
const SAYS = {
  superseded: "We have sent you a newer version since. Reload this page to open it.",
  newer: "We have sent you a newer version since. Reload this page to open it.",
  expired: "This price has expired. Message us and we'll send you a fresh one.",
  rejected: "You asked us to change this one. We'll send you a new version.",
  cancelled: "This booking is cancelled, so there is nothing to pay.",
  paid: "This is paid in full. Thank you.",
  partner: "Your travel expert will arrange the payment with you.",
  seats: "We're checking your seats first. You can pay here as soon as they're confirmed.",
  offline: "Online payment isn't available right now. Call or message us and we'll help.",
};
export const sayWhy = (why) => SAYS[why] ?? "This link can't be paid right now. Call or message us and we'll help.";

/** Said yes: the decision and the booking, once, however many times it is tapped. */
export async function approveQuotation(id, { actor, note } = {}) {
  const first = await getQuotation(id);
  if (!first) return { error: "No such quotation." };
  return oneAtATime(lockFor(first), () => approveNow(id, { actor, note }));
}

async function approveNow(id, { actor, note } = {}) {
  const result = await decide(id, "approved", { actor, note });
  if (result.error) return result;
  // An approved quotation with no booking behind it is a won lead that owes
  // nothing and reaches nobody.
  const converted = await convertQuotationToBooking(id, { actor });
  if (converted.error) console.error("[quote] approved but no booking was created:", converted.error);
  return { quotation: result.quotation, booking: converted.booking ?? null, warning: converted.error ?? null };
}

/** An address for the receipt, only where we have none. */
export async function keepEmail(quotation, booking, email) {
  const address = String(email ?? "").trim().toLowerCase();
  if (!address) return;
  const lead = quotation.leadId ? await getRecord("leads", quotation.leadId) : null;
  if (lead && !lead.email) await updateRecord("leads", lead.id, { email: address });
  if (booking && !booking.email) await updateRecord(BOOKINGS, booking.id, { email: address });
}

/**
 * The customer taps "Approve and pay" or "Pay".
 *
 * `amount` is what they typed, `seen` what the page said was paid already.
 * Returns `{ url }` for Razorpay's page, `{ paid: true }` when money arrived
 * meanwhile, or `{ error }`. An approval stands even when the payment page
 * could not be opened: they said yes, and the desk has heard it.
 */
export async function startQuotePayment(token, { amount, seen = 0, email } = {}) {
  const first = await getByToken(token);
  if (!first) return { error: "This link is no longer valid.", status: 404 };
  const rupees = Number(amount);
  if (!Number.isInteger(rupees) || rupees < 1) return { error: "Type an amount in whole rupees.", status: 400 };

  return oneAtATime(lockFor(first), async () => {
    let quotation = await getByToken(token);
    const check = (state) => {
      if (state.why) return { error: sayWhy(state.why), status: 409, reload: true };
      if (state.collected !== Number(seen)) return { error: `${money(state.collected)} is already paid on this trip. Check what is left before you pay more.`, status: 409, reload: true };
      if (rupees > state.due) return { error: `Only ${money(state.due)} is left to pay. Type that or less.`, status: 409 };
      return null;
    };

    let state = await moneyOn(quotation);
    const wrong = check(state);
    if (wrong) return wrong;

    await keepEmail(quotation, state.booking, email);
    if (quotation.status === "sent") {
      const said = await approveNow(quotation.id);
      if (said.error || !said.booking) return { error: said.error ?? "That didn't go through. Call or message us and we'll help.", status: 409 };
      quotation = said.quotation;
      state = await moneyOn(quotation);
    }

    // Has anything been paid since? Asked before a second link can exist.
    if (state.open.length && (await checkBookingPayments(state.booking.id)).recorded > 0) return { paid: true };
    state = await moneyOn(quotation);
    const changed = check(state);
    if (changed) return changed;

    const lasts = (l) => !l.expiresAt || new Date(l.expiresAt) - Date.now() > 5 * 60_000;
    const ready = state.open.find((l) => l.amount === rupees && (l.from !== "quotation" || l.quotationId === quotation.id) && lasts(l));
    if (ready) return { url: ready.url };

    const sorry = { error: "The payment page didn't open. Nothing was charged. Try again in a minute.", status: 502 };
    const closed = await closeOpenLinks(state.booking.id, (l) => l.from === "quotation");
    if (closed.paid) return { paid: true };
    if (closed.failed) return sorry;

    const booking = await getRecord(BOOKINGS, state.booking.id);
    const made = await createPaymentLink({
      booking,
      amount: rupees,
      kind: state.collected <= 0 ? "advance" : rupees === state.due ? "balance" : "instalment",
      description: `${quotation.title} (${booking.reference}, quotation v${quotation.version})`,
      expiresInDays: LASTS_DAYS,
      callbackUrl: `${SITE_URL}/q/${quotation.token}?paid=1`,
      notes: { quotationId: String(quotation.id), quotationVersion: String(quotation.version) },
    });
    if (made.error) return sorry;

    const now = await getRecord(BOOKINGS, booking.id);
    await updateRecord(BOOKINGS, booking.id, {
      paymentLinks: [
        ...(now.paymentLinks ?? []),
        { ...made.link, from: "quotation", quotationId: quotation.id, version: quotation.version, sentAt: new Date().toISOString() },
      ],
    });
    return { url: made.link.url };
  });
}

/**
 * Switch off open links on a booking that `which` picks. A link that turns out
 * to be paid is written down instead.
 */
async function closeOpenLinks(bookingId, which) {
  const out = { closed: 0, paid: false, failed: 0 };
  const booking = await getRecord(BOOKINGS, bookingId);
  const links = waiting(booking, booking ? await paymentsFor(bookingId) : []).filter(which);
  if (!links.length) return out;
  const became = new Map();
  for (const link of links) {
    const done = await cancelPaymentLink(link.id);
    if (done.error) {
      out.failed += 1;
      console.error(`[quote-pay] link ${link.id} could not be switched off: ${done.error}`);
    } else if (done.status === "paid") {
      out.paid = true;
    } else {
      out.closed += 1;
      became.set(link.id, done.status);
    }
  }
  if (out.paid) await checkBookingPayments(bookingId);
  if (became.size) {
    const fresh = await getRecord(BOOKINGS, bookingId);
    await updateRecord(BOOKINGS, bookingId, {
      paymentLinks: (fresh.paymentLinks ?? []).map((l) => (became.has(l.id) ? { ...l, status: became.get(l.id), closedAt: new Date().toISOString() } : l)),
    });
  }
  return out;
}

/** The desk is about to ask for money by hand: the page's own link goes first. */
export const closeQuoteLinks = (bookingId) => closeOpenLinks(bookingId, (l) => l.from === "quotation");

/**
 * Something changed: a payment came in, a newer version went out, the booking
 * was cancelled. Links the quotation page made go, since the page makes a
 * fresh one at the next tap. A link the desk sent stays, unless it asks for
 * more than is still owed: paying it could only mean a refund.
 */
export async function closeStaleLinks({ bookingId = null, leadId = null } = {}) {
  const booking = bookingId ? await getRecord(BOOKINGS, bookingId) : await openBookingForLead(leadId);
  if (!booking?.paymentLinks?.length) return;
  const due = booking.status === "cancelled" ? 0 : Math.max(0, (Number(booking.total) || 0) - (Number(booking.collected) || 0));
  await closeOpenLinks(booking.id, (l) => l.from === "quotation" || l.amount > due);
}

/**
 * The salesperson and the customer agreed another advance.
 *
 * Allowed once sent: the price is what the customer was shown and never moves
 * here, only how much of it they pay first.
 */
export async function setAdvance(id, { amount = null, percent = null, actor } = {}) {
  const first = await getQuotation(id);
  if (!first) return { error: "No such quotation." };
  return oneAtATime(lockFor(first), async () => {
    const quotation = await getQuotation(id);
    if (!["draft", "sent", "approved"].includes(quotation.status)) return { error: "This version is closed. Change the newest one." };
    const total = Number(quotation.total) || 0;
    if (amount !== null && !(amount >= 1 && amount <= total)) return { error: `The advance can be anything up to ${money(total)}.` };
    const before = await moneyOn(quotation);
    if (before.collected > 0 && before.collected >= before.advance) {
      return { error: `They have already paid ${money(before.collected)}. Ask for the rest from the booking.` };
    }

    const updated = await updateRecord(QUOTATIONS, id, {
      content: { ...(quotation.content ?? {}), paymentSchedule: withAdvance(quotation.content?.paymentSchedule, { amount, percent }) },
    });
    const advance = advanceForQuotation(updated);
    const booking = await bookingForQuotation(id);
    if (booking) {
      // Lowered to what they already paid: that is the yes they were waiting for.
      const enough = booking.status === "requested" && !booking.departureId && before.collected > 0 && before.collected >= advance;
      await updateRecord(BOOKINGS, booking.id, { advance, balance: Math.max(0, total - advance), ...(enough ? { status: "part-paid" } : {}) });
      if (enough) await syncLeadWithBookings(booking.leadId, { actor });
    }
    if (quotation.status !== "draft" && advance !== before.advance) {
      const lead = await getRecord("leads", quotation.leadId);
      if (lead) {
        await updateRecord("leads", lead.id, {
          notes: [
            ...(lead.notes ?? []),
            { body: `Advance on quotation v${quotation.version} is now ${money(advance)}, it was ${money(before.advance)}.`, at: new Date().toISOString(), byId: actor?.id ?? null, byName: actor?.name ?? null },
          ],
        });
      }
    }
    return { quotation: updated, advance };
  });
}

/** Which version's link a payment came through, when it came through one. */
export function versionPaid(payment, booking) {
  const note = String(payment?.note ?? "");
  return (booking?.paymentLinks ?? []).find((l) => l.version && l.url && note.endsWith(l.url))?.version ?? null;
}

const lastLook = new Map();
const onDay = (iso) => new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "short", timeZone: "Asia/Kolkata" });

/**
 * What the customer's page may show of the money, and nothing else: no ids of
 * ours, no notes, no staff. `look` asks Razorpay first, for somebody who has
 * just come back from paying.
 */
export async function payPanel(quotation, content, { look = false } = {}) {
  let state = await moneyOn(quotation);
  if (look && state.open.length && Date.now() - (lastLook.get(state.booking.id) ?? 0) > 4000) {
    if (lastLook.size > 500) lastLook.clear();
    lastLook.set(state.booking.id, Date.now());
    if ((await checkBookingPayments(state.booking.id)).recorded > 0) state = await moneyOn(quotation);
  }
  const lead = quotation.leadId ? await getRecord("leads", quotation.leadId) : null;
  return {
    newer: state.newer ?? null,
    state: {
      status: quotation.status,
      total: state.total,
      collected: state.collected,
      due: state.due,
      toConfirm: state.toConfirm,
      suggest: state.suggest,
      confirmed: state.confirmed,
      reference: quotation.status === "approved" ? state.booking?.reference ?? null : null,
      payments: state.payments.map((p, i) => ({ id: i, amount: p.amount, method: p.method, on: onDay(p.receivedAt) })).reverse(),
      later: state.later.map((l) => ({ amount: l.amount, words: dueWords(l) })),
      cancellation: content.cancellation ?? [],
      needEmail: !(state.booking?.email || lead?.email),
      why: state.why,
      said: state.why === "offline" && !state.collected ? "Approve it, and your travel expert will arrange the payment with you." : state.why && state.why !== "paid" ? sayWhy(state.why) : null,
      // Something they opened to pay is still open: worth waiting for.
      unsettled: state.open.some((l) => l.from === "quotation"),
      phone: CONTACT.phone,
    },
  };
}

/** The same money for the desk: every payment, the version it came through, and what is open. */
export async function deskMoney(quotation) {
  const state = await moneyOn(quotation);
  return {
    total: state.total,
    advance: state.advance,
    collected: state.collected,
    due: state.due,
    toConfirm: state.toConfirm,
    confirmed: state.confirmed,
    why: state.why,
    bookingId: state.booking?.id ?? null,
    reference: state.booking?.reference ?? null,
    later: state.later.map((l) => ({ amount: l.amount, words: dueWords(l) })),
    payments: state.payments.map((p) => ({
      id: p.id,
      amount: p.amount,
      method: p.method,
      reference: p.reference,
      on: onDay(p.receivedAt),
      by: p.recordedByName ?? null,
      version: versionPaid(p, state.booking),
    })),
    waiting: state.open.map((l) => ({ id: l.id, amount: l.amount, url: l.url, on: onDay(l.sentAt), fromPage: l.from === "quotation" })),
    failed: (state.booking?.paymentAttempts ?? []).filter((a) => !state.payments.some((p) => p.receivedAt > a.at)).length,
  };
}
