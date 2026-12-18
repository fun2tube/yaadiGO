import { z } from "zod";
import { SHARING_IDS, POLICY_IDS, pricedKinds, minBookingAmount, lowestPrice, formatRupees, balanceDueOn } from "@/lib/partners/offers-shared";

/**
 * The form check for a departure an agent offers. Kept apart from
 * offers-shared.js on purpose: public trip pages import that file for prices,
 * and the checker would otherwise land in every visitor's download.
 */

let offerSchema;
export function OfferSchema() {
  if (offerSchema) return offerSchema;
  offerSchema = build();
  return offerSchema;
}

function build() {
  const isoDate = z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Pick a date.")
    .refine((v) => !Number.isNaN(Date.parse(`${v}T00:00:00Z`)), "Pick a real date.");

  const rupees = (what) =>
    z.coerce
      .number({ message: `Enter the ${what}.` })
      .int(`The ${what} is in whole rupees.`)
      .min(500, `The ${what} looks too low.`)
      .max(1_000_000, `The ${what} looks too high.`);

  return z.object({
    start: isoDate,
    end: isoDate,
    capacity: z.coerce.number().int().min(1, "A departure needs at least one place.").max(200, "200 places is the most one departure can hold."),
    yaadigoSeats: z.coerce.number().int().min(0).max(200),
    prices: z
      .object(Object.fromEntries(SHARING_IDS.map((id) => [id, rupees(`${id} sharing price`).nullable().default(null)])))
      .refine((p) => SHARING_IDS.some((id) => p[id] != null), "Price at least one sharing type."),
    bookingAmount: rupees("booking amount"),
    policy: z.enum(POLICY_IDS, { message: "Pick a policy." }),
    minToRun: z.coerce.number().int().min(0).max(200).default(0),
    cutoffDays: z.coerce.number().int().min(1, "Close bookings at least a day before.").max(60).default(7),
    captainName: z.string().trim().max(60, "Keep the captain's name under 60 letters.").default(""),
    captainAbout: z.string().trim().max(200, "Keep the line about the captain under 200 letters.").default(""),
  });
}

/**
 * Parse and check an offer. Returns `{ offer }` or `{ problems }`, a list of
 * sentences in the order a person would fix them.
 *
 * `committed` is how many travellers are already booked or held on the
 * departure, so a size cannot drop below them.
 */
export function checkOffer(input, { commissionBps, commissionFixed = null, today = new Date().toISOString().slice(0, 10), committed = 0 } = {}) {
  const parsed = OfferSchema().safeParse(input);
  if (!parsed.success) {
    return { problems: [...new Set(parsed.error.issues.map((i) => i.message))] };
  }
  const offer = parsed.data;
  const problems = [];

  if (offer.start <= today) problems.push("The start date has to be in the future.");
  if (offer.end <= offer.start) problems.push("The trip has to end after it starts.");
  else if ((Date.parse(`${offer.end}T00:00:00Z`) - Date.parse(`${offer.start}T00:00:00Z`)) / 86_400_000 > 45) problems.push("A departure can run 45 days at most.");

  if (offer.capacity < committed) {
    problems.push(`${committed} ${committed === 1 ? "traveller is" : "travellers are"} already booked, so the departure needs at least ${committed} places.`);
  }
  if (offer.yaadigoSeats > offer.capacity) problems.push("Places for YaadiGo can't be more than the total places.");
  if (offer.minToRun > offer.capacity) problems.push("The minimum group can't be bigger than the total places.");

  // More people to a room is cheaper. A dearer quad than triple is a typo.
  const priced = pricedKinds(offer.prices);
  for (let i = 1; i < priced.length; i += 1) {
    const [cheaper, dearer] = [priced[i - 1], priced[i]];
    if (offer.prices[dearer.id] < offer.prices[cheaper.id]) {
      problems.push(`${dearer.label} should cost at least as much as ${cheaper.label.toLowerCase()}.`);
    }
  }

  const least = minBookingAmount(offer.prices, { commissionBps, commissionFixed });
  if (least != null && offer.bookingAmount < least) {
    problems.push(`The booking amount has to be at least ${formatRupees(least)}, YaadiGo's fee on these prices.`);
  }
  const lowest = lowestPrice(offer.prices);
  if (lowest != null && offer.bookingAmount > lowest) {
    problems.push("The booking amount can't be more than the lowest price.");
  }

  const due = balanceDueOn(offer.start, offer.policy);
  if (due && due <= today && offer.start > today) {
    problems.push("This start date is too close for the policy's balance due date. Pick a later date or a policy with a shorter notice.");
  }

  return problems.length ? { problems } : { offer: { ...offer, prices: Object.fromEntries(priced.map((k) => [k.id, offer.prices[k.id]])) } };
}
