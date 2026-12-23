/**
 * Online seat booking: the rules both the browser and the server read.
 *
 * A traveller on a partner's batch books like a movie ticket: pick the date,
 * the room sharing and how many, type a name and a phone number, and pay the
 * booking amount. The seats are kept for CHECKOUT_MINUTES while they pay, so
 * two people cannot buy the last seat at once, and nobody's seat sits on hold
 * for two days because they closed the tab.
 *
 * Every batch with a price sells this way: a partner's, and the ones YaadiGo
 * runs itself (Pankaj, 23 December 2026). The traveller may always send a seat
 * request instead, and then the desk confirms and sends the payment link.
 */

/** The cancellation policy on batches YaadiGo runs itself. */
export const OWN_POLICY = "standard";

/** The policy that covers a batch: the partner's choice, or YaadiGo's own. */
export const policyFor = (departure) => (departure?.agentId ? departure.policy : (departure?.policy ?? OWN_POLICY));

export const CHECKOUT_MINUTES = 15;

/** Today's date in India, as YYYY-MM-DD. */
export const todayInIndia = (now = Date.now()) => new Date(now + 330 * 60_000).toISOString().slice(0, 10);

/** Who released a hold when its checkout was never paid. */
export const UNPAID = "Not paid in time";

/** Is this batch sold online, with payment, rather than as a seat request? */
export function sellsOnline(departure) {
  if (!departure) return false;
  // A partner's batch needs the partner's own prices and booking amount.
  if (departure.agentId)
    return Boolean(departure.prices && departure.bookingAmount);
  return Number(departure.price) > 0;
}

const clean = (value, max) =>
  String(value ?? "")
    .trim()
    .replace(/\s+/g, " ")
    .slice(0, max);

/**
 * Indian mobile numbers only for now: the ticket and the agent's call both
 * go to this number, and a typo here is a traveller nobody can reach.
 */
export function normalisePhone(value) {
  let digits = String(value ?? "").replace(/\D/g, "");
  if (digits.length === 12 && digits.startsWith("91")) digits = digits.slice(2);
  if (digits.length === 11 && digits.startsWith("0")) digits = digits.slice(1);
  return /^[6-9]\d{9}$/.test(digits) ? digits : null;
}

export function checkContact({ name, phone, email } = {}) {
  const problems = {};
  const cleanName = clean(name, 80);
  if (cleanName.length < 2)
    problems.name = "Add the name the booking is under.";
  const cleanPhone = normalisePhone(phone);
  if (!cleanPhone)
    problems.phone = "Add a 10-digit mobile number. The ticket goes to it.";
  const cleanEmail = clean(email, 120).toLowerCase();
  if (cleanEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail))
    problems.email = "That email doesn't look right.";
  if (Object.keys(problems).length) return { problems };
  return {
    contact: { name: cleanName, phone: cleanPhone, email: cleanEmail || null },
  };
}

/**
 * Where a checkout stands, from the hold and the booking it made.
 *
 *   paying     seats kept, waiting for the payment
 *   confirmed  paid, seats are theirs
 *   expired    the window ran out before any payment arrived
 *   review     paid, but after the window, and the batch filled meanwhile:
 *              the desk moves them or refunds, and the page says so
 *   cancelled  the booking was cancelled later
 */
export function checkoutState({ hold, booking, now = Date.now() }) {
  // Closed by us because nobody paid: to the traveller the window ran out.
  if (booking?.status === "cancelled")
    return hold?.releasedByName === UNPAID && !((booking.collected ?? 0) > 0) ? "expired" : "cancelled";
  if (
    hold?.status === "converted" ||
    ["confirmed", "part-paid", "paid", "in-progress", "completed"].includes(
      booking?.status,
    )
  ) {
    return "confirmed";
  }
  if ((booking?.collected ?? 0) > 0) return "review";
  if (hold?.status === "active" && new Date(hold.expiresAt).getTime() > now)
    return "paying";
  return "expired";
}

export function minutesLeft(hold, now = Date.now()) {
  const ms = new Date(hold?.expiresAt ?? 0).getTime() - now;
  return Math.max(0, Math.ceil(ms / 60_000));
}
