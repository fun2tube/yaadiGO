import "server-only";

import { listRecords, removeRecord, upsertBy } from "@/lib/cms/records";
import { getTrip } from "@/lib/cms/catalogue";
import { SEAT_HOLDS } from "@/lib/cms/seats";
import { SITE_SETTINGS } from "@/lib/cms/site-settings";
import { assignmentsForTrip } from "@/lib/partners/agents";
import { quoteBooking } from "@/lib/tours";
import { cleanCode, cleanCoupon, cleanPromos, couponDiscount, couponLive, promoLive, yaadigoFee } from "@/lib/offers/shared";

/** Coupon codes, one record per code (Admin → Offers). See shared.js. */
export const COUPONS = "coupons";

export class OfferError extends Error {}

export async function listCoupons() {
  const rows = await listRecords(COUPONS).catch(() => []);
  return rows.sort((a, b) => String(b.updatedAt ?? "").localeCompare(String(a.updatedAt ?? "")));
}

export async function getCoupon(code) {
  const key = cleanCode(code);
  if (!key) return null;
  return (await listCoupons()).find((c) => c.code === key) ?? null;
}

export async function saveCoupon(input, { previousCode, by } = {}) {
  const { coupon, error } = cleanCoupon(input);
  if (error) throw new OfferError(error);
  const all = await listCoupons();
  const previous = previousCode ? cleanCode(previousCode) : null;
  if (coupon.code !== previous && all.some((c) => c.code === coupon.code)) throw new OfferError("That code already exists.");
  // A code that has been used keeps its name, so past bookings still point at it.
  if (previous && previous !== coupon.code && (await usesOf(previous)).total > 0) {
    throw new OfferError("This code has been used, so it can't be renamed. Switch it off and add a new one.");
  }
  if (previous && previous !== coupon.code) {
    const old = all.find((c) => c.code === previous);
    if (old) await removeRecord(COUPONS, old.id);
  }
  return upsertBy(COUPONS, "code", coupon.code, { ...coupon, updatedAt: new Date().toISOString(), updatedBy: by ?? null });
}

export async function deleteCoupon(code) {
  const coupon = await getCoupon(code);
  if (!coupon) return;
  if ((await usesOf(coupon.code)).total > 0) throw new OfferError("This code has been used, so it stays on record. Switch it off instead.");
  await removeRecord(COUPONS, coupon.id);
}

/** Uses of a code: paid bookings plus checkouts still open, so a last use can't be taken twice. */
export async function usesOf(code, phone = null, now = Date.now()) {
  const holds = (await listRecords(SEAT_HOLDS).catch(() => [])) ?? [];
  const counting = holds.filter(
    (h) => h.kind === "checkout" && h.couponCode === code && (h.status === "converted" || (h.status === "active" && new Date(h.expiresAt).getTime() > now)),
  );
  return { total: counting.length, byPhone: phone ? counting.filter((h) => h.phone === phone).length : 0 };
}

/**
 * The discount a code gives on a booking someone is about to make, or an
 * error to show them. Used by the booking panel's "Apply" and again by the
 * checkout itself, which never trusts the browser's number.
 */
export async function priceWithCoupon({ code, tripSlug, departureId, sharingId, pickupId, travellers, phone, payInFull = false }) {
  const coupon = await getCoupon(code);
  if (!coupon) return { error: "That code isn't valid." };
  const tour = await getTrip(String(tripSlug ?? ""));
  const departure = tour?.departures.find((d) => d.id === departureId);
  if (!departure) return { error: "Pick a date first." };
  const people = Math.trunc(Number(travellers));
  if (!(people >= 1 && people <= 10)) return { error: "Pick how many are going." };
  const quote = quoteBooking({ tour, departure, sharingId, pickupId, travellers: people });
  const assignment = (await assignmentsForTrip(tour.slug)).find((a) => a.agentId === departure.agentId && !a.endedAt);
  if (!assignment) return { error: "Codes work on dates that book online." };
  const fee = Math.min(yaadigoFee({ total: quote.total, commissionBps: assignment.commissionBps, commissionFixed: assignment.commissionFixed }), payInFull ? quote.total : quote.advance);
  const digits = String(phone ?? "").replace(/\D/g, "").slice(-10) || null;
  const result = couponDiscount(coupon, { tripSlug: tour.slug, travellers: people, total: quote.total, fee }, await usesOf(coupon.code, digits));
  if (result.error) return result;
  return { code: coupon.code, label: coupon.label, discount: result.discount, capped: result.capped };
}

/** Codes marked "show on the site" that are running today, for /offers and trip cards. */
export async function siteCoupons(now = Date.now()) {
  return (await listCoupons()).filter((c) => c.showOnSite && couponLive(c, { now }));
}

export async function getPromos() {
  const rows = await listRecords(SITE_SETTINGS).catch(() => []);
  return rows.find((r) => r.key === "promos")?.list ?? [];
}

export async function savePromos(list) {
  const { promos, error } = cleanPromos(list);
  if (error) throw new OfferError(error);
  await upsertBy(SITE_SETTINGS, "key", "promos", { key: "promos", list: promos, updatedAt: new Date().toISOString() });
  return promos;
}

export async function livePromos(now = Date.now()) {
  return (await getPromos()).filter((p) => promoLive(p, now));
}
