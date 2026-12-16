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
  let off = coupon.type === "percent" ? Math.round((total * coupon.amount) / 100) : coupon.amount;
  if (coupon.maxDiscount) off = Math.min(off, coupon.maxDiscount);
  const discount = Math.max(0, Math.min(off, Math.floor(fee ?? 0), total));
  if (discount <= 0) return { error: "That code can't be used on this booking." };
  return { discount, capped: discount < off };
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
