import { z } from "zod";

/**
 * What a partner agent sells on a departure, and the rules it has to meet
 * (marketplace phase 1, step 2). Shared by the partner form, the admin review
 * queue and the server, so the three can never disagree about what is
 * allowed. Nothing in here touches the database.
 *
 * Prices are whole rupees per person, like every other price on a departure.
 */

/** Room sharing an agent can price, cheapest first. */
export const SHARING_KINDS = [
  { id: "quad", label: "Quad sharing", short: "Quad", detail: "Four to a room" },
  { id: "triple", label: "Triple sharing", short: "Triple", detail: "Three to a room" },
  { id: "double", label: "Double sharing", short: "Double", detail: "Two to a room" },
];

const SHARING_IDS = SHARING_KINDS.map((k) => k.id);


/**
 * The three payment and cancellation policies an agent can pick from.
 *
 * Two payments at most: the booking amount when the traveller books, and the
 * balance by `balanceDueDays` before the start. `refunds` is read top down:
 * cancelling at least `days` before the start returns `share` of what the
 * trip costs, capped at what was paid. Below the last line nothing comes
 * back. Written by YaadiGo, not by each agent, so a traveller meets one of
 * three familiar policies across every operator.
 */
export const POLICY_TEMPLATES = [
  {
    id: "flexible",
    label: "Flexible",
    pitch: "Easiest for travellers to say yes to",
    balanceDueDays: 7,
    refunds: [
      { days: 15, share: 0.9 },
      { days: 7, share: 0.5 },
    ],
  },
  {
    id: "standard",
    label: "Standard",
    pitch: "What most trek and road-trip operators use",
    balanceDueDays: 10,
    refunds: [
      { days: 30, share: 0.9 },
      { days: 15, share: 0.5 },
      { days: 7, share: 0.25 },
    ],
  },
  {
    id: "firm",
    label: "Firm",
    pitch: "For trips with costs paid far in advance",
    balanceDueDays: 15,
    refunds: [
      { days: 30, share: 0.75 },
      { days: 15, share: 0.25 },
    ],
  },
];

const POLICY_IDS = POLICY_TEMPLATES.map((p) => p.id);

export function policyById(id) {
  return POLICY_TEMPLATES.find((p) => p.id === id) ?? null;
}

/** Share of the trip price returned when cancelling `daysBefore` days ahead. */
export function refundShare(policy, daysBefore) {
  for (const step of policy.refunds) if (daysBefore >= step.days) return step.share;
  return 0;
}

/** ₹ with Indian digit grouping: 10499 → "₹10,499". */
export function formatRupees(value) {
  return `₹${Number(value).toLocaleString("en-IN")}`;
}

const pct = (share) => `${Math.round(share * 100)}%`;

/** The policy in the words a traveller reads before paying. */
export function policyLines(policy) {
  const lines = [`Balance due ${policy.balanceDueDays} days before the trip starts.`];
  let upper = null;
  for (const step of policy.refunds) {
    const when = upper == null ? `${step.days} or more days before` : `${step.days} to ${upper - 1} days before`;
    lines.push(`Cancel ${when}: ${pct(step.share)} back.`);
    upper = step.days;
  }
  lines.push(`Cancel less than ${upper} days before: no refund.`);
  return lines;
}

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

export const OfferSchema = z.object({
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
});

/** The fields that change what a traveller pays or agrees to. These need YaadiGo's review. */
export const REVIEWED_FIELDS = ["start", "end", "prices", "bookingAmount", "policy"];

/** Seats and the run rules go live at once: they change no price or promise. */
export const INSTANT_FIELDS = ["capacity", "yaadigoSeats", "minToRun", "cutoffDays"];

export function pricedKinds(prices) {
  return SHARING_KINDS.filter((k) => prices?.[k.id] != null);
}

export function lowestPrice(prices) {
  const set = pricedKinds(prices).map((k) => prices[k.id]);
  return set.length ? Math.min(...set) : null;
}

export function highestPrice(prices) {
  const set = pricedKinds(prices).map((k) => prices[k.id]);
  return set.length ? Math.max(...set) : null;
}

/**
 * The least an agent may ask as a booking amount: YaadiGo's fee on the
 * dearest sharing price, rounded up to the next ₹100. Travellers pay YaadiGo
 * only the booking amount and the agent the rest, so the booking amount is
 * YaadiGo's fee collected up front (Pankaj, Dec 15, 2026): it must cover it.
 * The fee is a percentage (bps) or a fixed amount per booking for the trip.
 */
export function minBookingAmount(prices, commission) {
  const top = highestPrice(prices);
  if (top == null) return null;
  const { commissionBps = 0, commissionFixed = null } =
    typeof commission === "object" && commission ? commission : { commissionBps: commission };
  if (commissionFixed) return Math.ceil(commissionFixed / 100) * 100;
  return Math.ceil((top * (commissionBps ?? 0)) / 10000 / 100) * 100;
}

const DAY = 86_400_000;
const toTime = (iso) => Date.parse(`${iso}T00:00:00Z`);

/** The day the balance falls due, or null if the trip has no policy yet. */
export function balanceDueOn(start, policyId) {
  const policy = policyById(policyId);
  if (!policy || !start) return null;
  return new Date(toTime(start) - policy.balanceDueDays * DAY).toISOString().slice(0, 10);
}

/**
 * The first day a cancellation gets nothing back under the policy. Money paid
 * in full can go to the agent from then: a traveller who cancels is owed
 * nothing. Null without a policy.
 */
export function noRefundFrom(start, policyId) {
  const policy = policyById(policyId);
  if (!policy || !start) return null;
  const last = policy.refunds[policy.refunds.length - 1];
  return new Date(toTime(start) - (last.days - 1) * DAY).toISOString().slice(0, 10);
}

/**
 * Parse and check an offer. Returns `{ offer }` or `{ problems }`, a list of
 * sentences in the order a person would fix them.
 *
 * `committed` is how many travellers are already booked or held on the
 * departure, so a size cannot drop below them.
 */
export function checkOffer(input, { commissionBps, commissionFixed = null, today = new Date().toISOString().slice(0, 10), committed = 0 } = {}) {
  const parsed = OfferSchema.safeParse(input);
  if (!parsed.success) {
    return { problems: [...new Set(parsed.error.issues.map((i) => i.message))] };
  }
  const offer = parsed.data;
  const problems = [];

  if (offer.start <= today) problems.push("The start date has to be in the future.");
  if (offer.end <= offer.start) problems.push("The trip has to end after it starts.");
  else if ((toTime(offer.end) - toTime(offer.start)) / DAY > 45) problems.push("A departure can run 45 days at most.");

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

/** Which reviewed fields differ between what is live and what is proposed. */
export function reviewedChanges(live, proposed) {
  if (!live) return [...REVIEWED_FIELDS];
  return REVIEWED_FIELDS.filter((field) => JSON.stringify(live[field] ?? null) !== JSON.stringify(proposed[field] ?? null));
}

/** The offer's live shape on a departure, as the catalogue stores it. */
export function departureFields(offer) {
  return {
    start: offer.start,
    end: offer.end,
    price: lowestPrice(offer.prices),
    prices: offer.prices,
    bookingAmount: offer.bookingAmount,
    policy: offer.policy,
    capacity: offer.capacity,
    yaadigoSeats: offer.yaadigoSeats,
    minToRun: offer.minToRun,
    cutoffDays: offer.cutoffDays,
  };
}

/** A live departure back as an offer, to fill the edit form. */
export function offerFromDeparture(d) {
  return {
    start: d.start,
    end: d.end,
    capacity: d.capacity,
    yaadigoSeats: d.yaadigoSeats ?? 0,
    prices: d.prices ?? { triple: d.price },
    bookingAmount: d.bookingAmount ?? null,
    policy: d.policy ?? null,
    minToRun: d.minToRun ?? 0,
    cutoffDays: d.cutoffDays ?? 7,
  };
}
