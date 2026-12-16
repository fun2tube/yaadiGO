/**
 * Coupon codes and homepage promos (Admin → Offers). Shared by the admin
 * form, the checkout and the public pages, so they can't disagree. Nothing
 * here touches the database.
 *
 * Who pays for a discount: YaadiGo, out of its own fee on that booking. A
 * discount is never more than that fee, so the agent's share of a booking
 * never changes because of an offer. The discount is recorded on the booking
 * as a payment by "YaadiGo offer", which makes the booking add up for the
 * traveller and pays the agent as if the traveller had paid it.
 *
 * Nothing is on by default: no codes and no promos exist until someone
 * adds them in admin.
 */

export const COUPON_TYPES = [
  { value: "percent", label: "% off the trip" },
  { value: "flat", label: "₹ off the booking" },
];

/** Today's date in India, YYYY-MM-DD, for valid-from/to checks. */
export function istDay(now = Date.now()) {
  return new Date(now + 330 * 60 * 1000).toISOString().slice(0, 10);
}

const str = (v, max) => (typeof v === "string" ? v.trim().slice(0, max) : "");
const int = (v) => {
  const n = Math.trunc(Number(v));
  return Number.isFinite(n) && String(v ?? "").trim() !== "" ? n : null;
};
const day = (v) => (/^\d{4}-\d{2}-\d{2}$/.test(str(v, 10)) ? str(v, 10) : "");

export function cleanCode(code) {
  return str(code, 24).toUpperCase().replace(/\s+/g, "");
}

/** Validate a coupon from the admin form. Returns { coupon } or { error }. */
export function cleanCoupon(input = {}) {
  const code = cleanCode(input.code);
  if (!/^[A-Z0-9-]{3,24}$/.test(code)) return { error: "Codes are 3 to 24 letters, numbers or dashes, like DIWALI10." };
  if (RESERVED_CODES.includes(code) || code.startsWith("REF-")) return { error: "That name is kept for the automatic deals. Pick another." };
  const type = COUPON_TYPES.some((t) => t.value === input.type) ? input.type : null;
  if (!type) return { error: "Pick % off or ₹ off." };
  const amount = int(input.amount);
  if (type === "percent" && !(amount >= 1 && amount <= 90)) return { error: "A percentage is between 1 and 90." };
  if (type === "flat" && !(amount >= 1 && amount <= 1000000)) return { error: "Enter the rupees off." };
  const maxDiscount = int(input.maxDiscount);
  if (maxDiscount !== null && maxDiscount < 1) return { error: "The most off is a positive amount, or leave it empty." };
  const validFrom = day(input.validFrom);
  const validTo = day(input.validTo);
  if (validFrom && validTo && validTo < validFrom) return { error: "The end date is before the start date." };
  const maxUses = int(input.maxUses);
  if (maxUses !== null && maxUses < 1) return { error: "Total uses is at least 1, or leave it empty for no limit." };
  const perPhone = int(input.perPhone);
  if (perPhone !== null && perPhone < 1) return { error: "Uses per phone is at least 1, or leave it empty." };
  const minTravellers = int(input.minTravellers);
  if (minTravellers !== null && !(minTravellers >= 1 && minTravellers <= 20)) return { error: "Minimum travellers is 1 to 20." };
  const trips = Array.isArray(input.trips) ? [...new Set(input.trips.map((t) => str(t, 120)).filter(Boolean))].slice(0, 200) : [];
  return {
    coupon: {
      code,
      label: str(input.label, 80),
      type,
      amount,
      maxDiscount,
      validFrom,
      validTo,
      maxUses,
      perPhone,
      minTravellers,
      trips,
      active: Boolean(input.active),
      showOnSite: Boolean(input.showOnSite),
    },
  };
}

/** Short words for the offer, like "10% off" or "₹1,000 off". */
export function couponHeadline(coupon) {
  if (!coupon) return "";
  return coupon.type === "percent" ? `${coupon.amount}% off` : `₹${coupon.amount.toLocaleString("en-IN")} off`;
}

/** Whether a code can be shown or used today for this trip (dates, on/off, trip list). */
export function couponLive(coupon, { tripSlug, now = Date.now() } = {}) {
  if (!coupon?.active) return false;
  const today = istDay(now);
  if (coupon.validFrom && today < coupon.validFrom) return false;
  if (coupon.validTo && today > coupon.validTo) return false;
  if (tripSlug && coupon.trips?.length && !coupon.trips.includes(tripSlug)) return false;
  return true;
}

/**
 * The discount on one booking, in whole rupees.
 *
 * @param coupon     a saved coupon
 * @param booking    { tripSlug, travellers, total, fee } — `fee` is YaadiGo's
 *                   fee on this booking, the most a discount can be
 * @param usage      { total, byPhone } uses so far, paid or being paid
 */
export function couponDiscount(coupon, { tripSlug, travellers, total, fee }, usage = { total: 0, byPhone: 0 }, now = Date.now()) {
  if (!coupon) return { error: "That code isn't valid." };
  if (!couponLive(coupon, { now })) return { error: "That code isn't running right now." };
  if (coupon.trips?.length && !coupon.trips.includes(tripSlug)) return { error: "That code isn't for this trip." };
  if (coupon.minTravellers && travellers < coupon.minTravellers) return { error: `That code needs at least ${coupon.minTravellers} travellers.` };
  if (coupon.maxUses && usage.total >= coupon.maxUses) return { error: "That code has been used up." };
  if (coupon.perPhone && usage.byPhone >= coupon.perPhone) return { error: "You've already used that code." };
  const { discount, capped } = amountOff(coupon, { total, fee });
  if (discount <= 0) return { error: "That code can't be used on this booking." };
  return { discount, capped };
}

/** YaadiGo's fee on a booking: fixed rupees per booking, or a share of the trip. */
export function yaadigoFee({ total, commissionBps, commissionFixed }) {
  if (commissionFixed) return Math.min(Number(commissionFixed) || 0, total);
  return Math.floor((total * (Number(commissionBps) || 0)) / 10000);
}

/** Validate homepage promo banners. Returns { promos } or { error }. */
export function cleanPromos(list = []) {
  if (!Array.isArray(list)) return { error: "Promos weren't sent as a list." };
  if (list.length > 12) return { error: "Twelve promos at most." };
  const promos = [];
  for (const p of list) {
    const title = str(p?.title, 60);
    if (!title) return { error: "Every promo needs a title." };
    const link = str(p?.link, 300);
    if (link && !/^\/[\w\-/?=&%.]*$/.test(link) && !/^https:\/\/[\w.-]+(\/\S*)?$/.test(link)) {
      return { error: `The link on "${title}" should be a page on the site (/group-tours/…) or an https address.` };
    }
    const from = day(p?.from);
    const to = day(p?.to);
    if (from && to && to < from) return { error: `The end date on "${title}" is before its start.` };
    promos.push({
      title,
      line: str(p?.line, 140),
      link,
      code: p?.code ? cleanCode(p.code) : "",
      image: p?.image && typeof p.image === "object" ? { id: str(p.image.id, 120), url: str(p.image.url, 500), alt: str(p.image.alt, 140) } : null,
      from,
      to,
      on: Boolean(p?.on),
    });
  }
  return { promos };
}

export function promoLive(promo, now = Date.now()) {
  if (!promo?.on) return false;
  const today = istDay(now);
  return !(promo.from && today < promo.from) && !(promo.to && today > promo.to);
}

/**
 * Automatic deals (Admin → Offers). All off, with no amounts, until set.
 *
 * - group: when this many or more travel on one booking (4 is Pankaj's number).
 * - earlyBird: the first N seats YaadiGo sells on each date.
 * - referral: every paid booking gets an invite code; a friend who uses it
 *   gets this off. What the person who invited them gets is not decided yet.
 *
 * One booking gets ONE discount, the biggest of a typed code and these
 * deals, and like a code it is capped at YaadiGo's fee on that booking.
 */
export const RESERVED_CODES = ["GROUP", "EARLYBIRD"];

export const DEAL_DEFAULTS = {
  group: { on: false, minTravellers: 4, type: "percent", amount: null, maxDiscount: null },
  earlyBird: { on: false, firstSeats: null, type: "percent", amount: null, maxDiscount: null },
  referral: { on: false, type: "flat", amount: null, maxDiscount: null },
};

export const DEAL_LABELS = { GROUP: "Group deal", EARLYBIRD: "Early bird" };

function cleanAmount(input, name) {
  const type = COUPON_TYPES.some((t) => t.value === input?.type) ? input.type : "percent";
  const amount = int(input?.amount);
  const maxDiscount = int(input?.maxDiscount);
  const on = Boolean(input?.on);
  if (amount !== null) {
    if (type === "percent" && !(amount >= 1 && amount <= 90)) return { error: `${name}: a percentage is between 1 and 90.` };
    if (type === "flat" && !(amount >= 1 && amount <= 1000000)) return { error: `${name}: enter the rupees off.` };
  }
  if (on && amount === null) return { error: `${name}: set how much off before switching it on.` };
  if (maxDiscount !== null && maxDiscount < 1) return { error: `${name}: the most off is a positive amount, or leave it empty.` };
  return { value: { on, type, amount, maxDiscount } };
}

/** Validate the automatic deals from the admin form. Returns { deals } or { error }. */
export function cleanDeals(input = {}) {
  const group = cleanAmount(input.group, "Group deal");
  if (group.error) return group;
  const minTravellers = int(input.group?.minTravellers);
  if (!(minTravellers >= 2 && minTravellers <= 20)) return { error: "Group deal: travellers is 2 to 20." };
  const early = cleanAmount(input.earlyBird, "Early bird");
  if (early.error) return early;
  const firstSeats = int(input.earlyBird?.firstSeats);
  if (firstSeats !== null && !(firstSeats >= 1 && firstSeats <= 100)) return { error: "Early bird: first seats is 1 to 100." };
  if (early.value.on && firstSeats === null) return { error: "Early bird: set how many seats before switching it on." };
  const referral = cleanAmount(input.referral, "Invite a friend");
  if (referral.error) return referral;
  return { deals: { group: { ...group.value, minTravellers }, earlyBird: { ...early.value, firstSeats }, referral: referral.value } };
}

export function mergeDeals(saved) {
  const d = DEAL_DEFAULTS;
  return {
    group: { ...d.group, ...(saved?.group ?? {}) },
    earlyBird: { ...d.earlyBird, ...(saved?.earlyBird ?? {}) },
    referral: { ...d.referral, ...(saved?.referral ?? {}) },
  };
}

/** Rupees off for an amount rule, capped at its own most, the fee and the total. */
export function amountOff(rule, { total, fee }) {
  let off = rule.type === "percent" ? Math.round((total * rule.amount) / 100) : rule.amount;
  if (rule.maxDiscount) off = Math.min(off, rule.maxDiscount);
  const discount = Math.max(0, Math.min(off, Math.floor(fee ?? 0), total));
  return { discount, capped: discount < off };
}

/** The automatic deals this booking qualifies for, each with its discount. */
export function dealCandidates(deals, { travellers, bookedOnDate, total, fee }) {
  const out = [];
  const g = deals?.group;
  if (g?.on && g.amount && travellers >= g.minTravellers) out.push({ code: "GROUP", label: DEAL_LABELS.GROUP, ...amountOff(g, { total, fee }) });
  const e = deals?.earlyBird;
  if (e?.on && e.amount && e.firstSeats && (bookedOnDate ?? 0) + travellers <= e.firstSeats) {
    out.push({ code: "EARLYBIRD", label: DEAL_LABELS.EARLYBIRD, ...amountOff(e, { total, fee }) });
  }
  return out.filter((c) => c.discount > 0);
}

/** A short public line for a deal, or "" when it is off. */
export function dealLine(key, deal) {
  if (!deal?.on || !deal.amount) return "";
  const off = deal.type === "percent" ? `${deal.amount}% off` : `₹${deal.amount.toLocaleString("en-IN")} off`;
  if (key === "group") return `${off} when ${deal.minTravellers} or more of you book together`;
  if (key === "earlyBird") return `${off} on the first ${deal.firstSeats} seats of every date`;
  if (key === "referral") return `${off} for a friend you invite, with the code on your ticket`;
  return "";
}
