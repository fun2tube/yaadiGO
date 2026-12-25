/**
 * The non-price content of a quotation.
 *
 * Defaults live here rather than in the builder so a salesperson in a hurry
 * still sends a complete document.
 *
 * NOTE, 2026-10-09: an earlier version of this comment claimed every one is
 * "editable per quotation". That is true of the SCHEMA — overrides are stored
 * in the quotation's `content` and the blocks render whatever they are given —
 * and false of the PRODUCT: `quote-builder.js` exposes no input for any of
 * them, so in practice these are policy set in code. Backlog #115 adds the
 * editing UI, #116 the named policy library. See
 * docs/design/team-operating-model.md §9.
 *
 * Safe to import from the browser: no server-only dependencies.
 */

import { packingFor, declarationText } from "@/lib/crm/quote-extras";
import { policyById } from "@/lib/partners/offers-shared";

export const TEMPLATES = [
  {
    value: "simple",
    label: "Simple",
    blurb: "One page, price first. For a repeat customer or someone who has decided.",
    hero: false,
    dayImages: false,
    flights: false,
  },
  {
    value: "modern",
    label: "Modern",
    blurb: "Hero image and day cards. The everyday quotation.",
    hero: true,
    dayImages: false,
    flights: true,
  },
  {
    value: "detailed",
    label: "Detailed",
    blurb: "Everything — per-day images, hotels, flights, full policy. For big trips.",
    hero: true,
    dayImages: true,
    flights: true,
  },
];

export const TEMPLATE_VALUES = TEMPLATES.map((t) => t.value);

export function templateMeta(value) {
  return TEMPLATES.find((t) => t.value === value) ?? TEMPLATES[1];
}

/**
 * Payment schedule.
 *
 * The booking schedule YaadiGo actually uses.
 *
 * Taken from the company's own Spiti brochure, replacing invented percentages
 * that had been shipping as the default — a quotation carrying terms the
 * business never agreed to is a contract nobody can honour.
 *
 * The advance is a FLAT amount per person, not a percentage, which is why the
 * first row carries `amountPerPerson` instead of `percent`.
 */
export const DEFAULT_PAYMENT_SCHEDULE = [
  { label: "Advance to confirm your booking", amountPerPerson: 5000, when: "On acceptance" },
  { label: "50% of the package", percent: 50, when: "One month before departure" },
  // A remainder, not a percentage. This row used to say `percent: 50` and was
  // printed as "· 50%" next to ₹22,077 of a ₹64,155 trip — the advance had
  // already come off it. The amount is whatever is left.
  { label: "Balance", remainder: true, when: "Seven days before departure" },
];

/**
 * What a new quotation asks for: half now, the rest when the website's
 * Standard policy says the balance is due.
 *
 * Pankaj, 25 Dec 2026: "as per our policy like 50% payment advance", which the
 * salesperson can change for one customer, and "yes use the standard policy".
 * The terms are written onto each quotation when it is made (standardTerms). A
 * sent quotation without its own is an older one and keeps the DEFAULT_ terms,
 * because that is what its customer was told.
 */
const STANDARD = policyById("standard");
export const ADVANCE_PERCENT = 50;
export const NEW_PAYMENT_SCHEDULE = [
  { label: "Advance to confirm your booking", percent: ADVANCE_PERCENT, when: "On acceptance" },
  { label: "Balance", remainder: true, when: `${STANDARD.balanceDueDays} days before the trip starts`, daysBefore: STANDARD.balanceDueDays },
];

/** The same schedule with another advance: `{ amount }` in rupees or `{ percent }`. The other rows stay. */
export function withAdvance(schedule, { amount = null, percent = null } = {}) {
  const [first, ...rest] = schedule?.length ? schedule : DEFAULT_PAYMENT_SCHEDULE;
  const row = { label: first.label ?? "Advance to confirm your booking", when: first.when ?? "On acceptance" };
  return [{ ...row, ...(amount ? { fixed: Math.round(amount) } : { percent: percent ?? ADVANCE_PERCENT }) }, ...rest];
}

const DAYS_BEFORE = { "One month before departure": 30, "Seven days before departure": 7 };

/** What is still to pay after `collected`, in order, with the day where we know it. */
export function instalmentsAfter(rows, collected, startDate, today = new Date().toISOString().slice(0, 10)) {
  const out = [];
  let upTo = 0;
  let from = collected;
  for (const row of rows ?? []) {
    upTo += row.amount;
    if (upTo <= from) continue;
    const days = row.daysBefore ?? DAYS_BEFORE[row.when];
    const start = /^\d{4}-\d{2}-\d{2}/.test(String(startDate ?? "")) ? String(startDate).slice(0, 10) : null;
    let date = null;
    if (days && start) {
      const d = new Date(`${start}T00:00:00Z`);
      d.setUTCDate(d.getUTCDate() - days);
      date = d.toISOString().slice(0, 10);
    }
    out.push({ amount: upTo - from, when: row.when ?? "", date, overdue: Boolean(date && date < today) });
    from = upTo;
  }
  return out;
}

/** "by 8 June 2027", "seven days before departure", or "before you travel" when that day has gone. */
export function dueWords(next) {
  if (!next) return "";
  if (next.overdue) return "before you travel";
  if (next.date) return `by ${new Date(`${next.date}T00:00:00Z`).toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" })}`;
  return next.when ? next.when.charAt(0).toLowerCase() + next.when.slice(1) : "before departure";
}

/**
 * The advance — the ONE rule for it.
 *
 * The first row of the schedule. The booking, the bookings board and the
 * payment link all read this, so the figure on the customer's page is the
 * figure the desk asks for. Until 2026-10-14 the booking used a separate 25%
 * rule and the board asked for ₹16,039 while the customer's page said
 * ₹10,000 (review 2026-10-14-full-function-test, F7).
 */
export function advanceFromSchedule(total, schedule = DEFAULT_PAYMENT_SCHEDULE, travellers = 1) {
  const rows = paymentSchedule(total, schedule, travellers);
  const advance = rows[0]?.amount ?? 0;
  return Math.min(Math.max(0, advance), Math.max(0, Number(total) || 0));
}

export function paymentSchedule(total, schedule = DEFAULT_PAYMENT_SCHEDULE, travellers = 1) {
  // Rounded to whole rupees, with the remainder pushed into the LAST row so
  // the instalments always sum back to the total. A schedule that adds up to
  // ₹3 less than the invoice is the kind of thing a customer notices and an
  // accountant cannot reconcile.
  const heads = Math.max(1, Number(travellers) || 1);

  // A flat per-person advance (ours is Rs 5,000 each) is not a percentage of
  // the total, and treating it as one would quote the wrong deposit on every
  // booking that is not exactly average.
  const rows = schedule.map((row) => ({
    ...row,
    amount: row.remainder
      ? 0
      : row.fixed
        ? Math.round(row.fixed)
      : row.amountPerPerson
        ? Math.round(row.amountPerPerson * heads)
        : Math.round((Number(total) || 0) * ((row.percent ?? 0) / 100)),
  }));
  // A schedule saved before `remainder` existed still says "percent: 50" on
  // its last row; it keeps working, because the last row absorbs the drift
  // either way. Its LABEL is fixed in the renderer (the last row never prints
  // a percentage).
  //
  // No row may ask for more than is still owed. On a short trip the flat
  // advance can be most of the total (₹10,000 of ₹12,074 for two people), and
  // the 50% row on top of it pushed the balance to −₹3,963 on a real PDF
  // (Dec 22). Now the advance is capped at the total, a middle row that no
  // longer fits is skipped, the last row takes the rest, and rows that come
  // to nothing are left out (never the first).
  const owed = Math.max(0, Number(total) || 0);
  let left = owed;
  rows.forEach((row, i) => {
    if (i === rows.length - 1) {
      row.amount = left;
    } else if (i === 0) {
      row.amount = Math.min(Math.max(0, row.amount), left);
    } else {
      // A middle instalment that no longer fits is skipped whole, so a row
      // labelled "50% of the package" never shows some other amount.
      row.amount = row.amount <= left ? Math.max(0, row.amount) : 0;
    }
    left -= row.amount;
  });
  return rows.filter((row, i) => i === 0 || row.amount > 0);
}

export const DEFAULT_HOW_TO_BOOK = [
  "Tell us you are happy with this plan — reply here, or approve it at the link above.",
  "We confirm availability with the hotels and transport on your dates.",
  "Pay the advance below. Your booking is confirmed once we receive it.",
  "Vouchers, tickets and driver details reach you seven days before departure.",
];

/**
 * How the money can actually be sent.
 *
 * From the company brochure. Named options rather than one bank block, because
 * a customer who cannot use the first one needs to see the second without
 * asking — and asking is where a confirmed booking goes quiet for two days.
 */
export const DEFAULT_PAYMENT_OPTIONS = [
  {
    label: "Bank transfer",
    lines: [
      "Yaadigo Networks Pvt Ltd",
      "Account 201003067339 · Current",
      "IFSC INDB0000370 · Nehru Place",
    ],
  },
  {
    label: "Payment link",
    // Stated plainly: a fee discovered at the payment screen is the most
    // common reason an Indian checkout is abandoned.
    lines: ["We send a secure link.", "A 2.5% gateway charge applies."],
  },
  { label: "Google Pay", lines: ["73-73-73-4778"] },
];

/**
 * Cancellation terms.
 *
 * Deliberately concrete. "Cancellation charges as applicable" is the line that
 * causes the argument, because it means nothing until someone cancels and then
 * it means whatever the operator says.
 */
export const DEFAULT_CANCELLATION = [
  { window: "More than 30 days before departure", charge: "70% of the package rate" },
  { window: "29 to 8 days before departure", charge: "50% of the package rate" },
  { window: "Less than 7 days, or no-show", charge: "No refund" },
  { window: "The advance booking amount", charge: "Not refundable" },
  { window: "Flights", charge: "As per the airline's own policy" },
];

const percent = (share) => `${Math.round(share * 100)}%`;

/** The website's Standard policy (/refunds), row by row, read from the same place that page reads it. */
export const STANDARD_CANCELLATION = [
  ...STANDARD.refunds.map((step, i, all) => ({
    window: i === 0 ? `${step.days} or more days before` : `${step.days} to ${all[i - 1].days - 1} days before`,
    charge: `${percent(step.share)} of what you paid comes back`,
  })),
  { window: `Less than ${STANDARD.refunds.at(-1).days} days before`, charge: "No refund" },
  { window: "The payment company's charge", charge: "Taken off the refund" },
  { window: "Flights", charge: "As per the airline's own policy" },
];

export const NEW_HOW_TO_BOOK = [
  "Approve this plan on your quotation page, or tell us what to change.",
  "Pay the advance on the same page. Your booking is confirmed once we receive it.",
  "We book your hotels and transport for your dates.",
  "Vouchers, tickets and driver details reach you seven days before departure.",
];

/** The same ways to pay, without the 2.5% line: the links never added it (Pankaj, 25 Dec 2026). */
export const NEW_PAYMENT_OPTIONS = DEFAULT_PAYMENT_OPTIONS.map((o) => (o.label === "Payment link" ? { ...o, lines: ["We send a secure link."] } : o));

/** What every new quotation is made with. */
export function standardTerms({ advance = null } = {}) {
  return {
    policy: "standard",
    paymentSchedule: advance ? withAdvance(NEW_PAYMENT_SCHEDULE, { amount: advance }) : NEW_PAYMENT_SCHEDULE,
    cancellation: STANDARD_CANCELLATION,
    howToBook: NEW_HOW_TO_BOOK,
    paymentOptions: NEW_PAYMENT_OPTIONS,
  };
}

/** The terms on a quotation as its customer has them, written out in full. */
export function termsOn(content = {}) {
  return {
    paymentSchedule: content?.paymentSchedule ?? DEFAULT_PAYMENT_SCHEDULE,
    cancellation: content?.cancellation ?? DEFAULT_CANCELLATION,
    howToBook: content?.howToBook ?? DEFAULT_HOW_TO_BOOK,
    paymentOptions: content?.paymentOptions ?? DEFAULT_PAYMENT_OPTIONS,
    ...(content?.policy ? { policy: content.policy } : {}),
  };
}

export const DEFAULT_TERMS = [
  "Prices are subject to availability at the time of confirmation.",
  "Hotels named are indicative. If one is unavailable we substitute a property of the same or better standard and tell you before confirming.",
  "Airfare is not held until ticketed. A fare change between quotation and ticketing is passed on at cost, with your approval first.",
  "Government taxes, fuel surcharges and entry fees are as applicable on the date of travel.",
  "Please carry valid photo identification. International travel needs a passport valid for six months beyond your return date.",
  "We are not liable for delays or changes caused by weather, roadblocks, strikes or other events outside our control, but we will always rebook what we can.",
];

/** What the customer sees before the price — two or three lines, no adjectives. */
export function defaultOverview({ destination, durationDays, travellers }) {
  const parts = [];
  if (destination) parts.push(`${destination}`);
  if (durationDays) parts.push(`${durationDays} days`);
  if (travellers) parts.push(`${travellers} travellers`);
  return parts.length
    ? `${parts.join(" · ")}. Everything below is arranged by us — stays, transport and the day-by-day. Tell us what to change and we will rebuild it around your dates.`
    : "";
}

/** Seed a quotation's content block. One already sent keeps the terms it went out with. */
export function defaultContent(quotation = {}) {
  const terms = quotation.sentAt || (quotation.status && quotation.status !== "draft") ? termsOn() : standardTerms();
  return {
    ...terms,
    template: "modern",
    heroImageId: null,
    overview: defaultOverview({
      destination: quotation.destination,
      durationDays: quotation.durationDays,
      travellers: quotation.travellers,
    }),
    hotels: [],
    flights: [],
    // The attractions block — what the customer will actually see, with a
    // photograph where we have one. Starts empty: a generic "visit the
    // beautiful valley" is worse than nothing, and the salesperson or the AI
    // draft fills it with the real stops on THIS trip.
    highlights: [],
    // Who is answerable for the trip. Filled from the quotation's owner when
    // it is rendered, so the customer has a name and a number rather than
    // "our support team".
    owner: null,
    // Brochure blocks. The packing list is chosen from the destination; the
    // galleries and map start empty because they need real photographs of
    // THIS trip, and a stock image of someone else is worse than none.
    thingsToCarry: packingFor(quotation.destination),
    stayPhotos: [],
    transportPhotos: [],
    routeMapId: null,
    routeMapUrl: null,
    declaration: declarationText(),
    termsList: DEFAULT_TERMS,
  };
}
