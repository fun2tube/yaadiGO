import "server-only";

import { listRecords, removeRecord, upsertBy } from "@/lib/cms/records";
import { getTrip } from "@/lib/cms/catalogue";
import { SEAT_HOLDS } from "@/lib/cms/seats";
import { SITE_SETTINGS } from "@/lib/cms/site-settings";
import { assignmentsForTrip } from "@/lib/partners/agents";
import { quoteBooking } from "@/lib/tours";
import { createHash } from "node:crypto";
import {
  cleanCode,
  cleanCoupon,
  cleanDeals,
  cleanPromos,
  couponDiscount,
  couponLive,
  dealCandidates,
  mergeDeals,
  promoLive,
  RESERVED_CODES,
  yaadigoFee,
} from "@/lib/offers/shared";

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
 * The discount on a booking someone is about to make: the biggest of the code
 * they typed (if any) and the automatic deals it qualifies for. Used by the
 * booking panel and again by the checkout itself, which never trusts the
 * browser's number. Returns {} when nothing applies, or { error } for a typed
 * code that can't be used.
 */
export async function priceWithCoupon({ code, tripSlug, departureId, sharingId, pickupId, travellers, phone, payInFull = false }) {
  const raw = cleanCode(code ?? "");
  // The automatic deals' own names are not codes to type.
  const typed = RESERVED_CODES.includes(raw) ? "" : raw;
  const tour = await getTrip(String(tripSlug ?? ""));
  const departure = tour?.departures.find((d) => d.id === departureId);
  if (!departure) return typed ? { error: "Pick a date first." } : {};
  const people = Math.trunc(Number(travellers));
  if (!(people >= 1 && people <= 10)) return typed ? { error: "Pick how many are going." } : {};
  const quote = quoteBooking({ tour, departure, sharingId, pickupId, travellers: people });
  const assignment = (await assignmentsForTrip(tour.slug)).find((a) => a.agentId === departure.agentId && !a.endedAt);
  // Discounts come out of YaadiGo's fee on a partner's trip. YaadiGo's own
  // trips have no fee to take them from, so no code applies there yet.
  if (!assignment) return typed ? { error: "This code doesn't work on this date." } : {};
  const fee = Math.min(yaadigoFee({ total: quote.total, commissionBps: assignment.commissionBps, commissionFixed: assignment.commissionFixed }), payInFull ? quote.total : quote.advance);
  const deals = await getDeals();
  const candidates = dealCandidates(deals, { travellers: people, bookedOnDate: departure.booked, total: quote.total, fee });

  if (typed) {
    const coupon = await getCoupon(typed);
    if (!coupon) return { error: "That code isn't valid." };
    const digits = String(phone ?? "").replace(/\D/g, "").slice(-10) || null;
    let rule = coupon;
    if (coupon.kind === "referral") {
      if (!deals.referral.on || !deals.referral.amount) return { error: "Invite codes aren't running right now." };
      if (digits && coupon.referrerPhone === digits) return { error: "That's your own invite code. Share it with a friend." };
      rule = { ...coupon, ...deals.referral, active: true, validFrom: "", validTo: "", trips: [], minTravellers: null };
    }
    const result = couponDiscount(rule, { tripSlug: tour.slug, travellers: people, total: quote.total, fee }, await usesOf(coupon.code, digits));
    if (result.error) return result;
    candidates.push({ code: coupon.code, label: coupon.kind === "referral" ? "Friend's invite" : coupon.label, ...result });
  }
  const best = candidates.sort((a, b) => b.discount - a.discount)[0];
  if (!best) return {};
  return { code: best.code, label: best.label, discount: best.discount, capped: best.capped, auto: best.code !== typed };
}

export async function getDeals() {
  const rows = await listRecords(SITE_SETTINGS).catch(() => []);
  return mergeDeals(rows.find((r) => r.key === "deals")?.deals);
}

export async function saveDeals(input) {
  const { deals, error } = cleanDeals(input);
  if (error) throw new OfferError(error);
  await upsertBy(SITE_SETTINGS, "key", "deals", { key: "deals", deals, updatedAt: new Date().toISOString() });
  return deals;
}

/** A booking's invite code, REF- and six letters/numbers from its id. */
export function referralCodeFor(bookingId) {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const bytes = createHash("sha256").update(`yaadigo-ref:${bookingId}`).digest();
  return `REF-${[...bytes.subarray(0, 6)].map((b) => alphabet[b % alphabet.length]).join("")}`;
}

/** Make (once) the invite code for a paid booking, when invites are switched on. */
export async function ensureReferralCode({ bookingId, phone }) {
  const deals = await getDeals();
  if (!deals.referral.on || !bookingId) return null;
  const code = referralCodeFor(bookingId);
  if (await getCoupon(code)) return code;
  await upsertBy(COUPONS, "code", code, {
    code,
    kind: "referral",
    label: "Invite a friend",
    type: deals.referral.type,
    amount: deals.referral.amount,
    active: true,
    showOnSite: false,
    trips: [],
    perPhone: 1,
    referrerBookingId: bookingId,
    referrerPhone: String(phone ?? "").replace(/\D/g, "").slice(-10) || null,
    updatedAt: new Date().toISOString(),
  });
  return code;
}

/** Codes marked "show on the site" that are running today, for /offers and trip cards. */
export async function siteCoupons(now = Date.now()) {
  return (await listCoupons()).filter((c) => c.kind !== "referral" && c.showOnSite && couponLive(c, { now }));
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
