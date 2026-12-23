/**
 * A ₹1 trip for checking real payments on the live site (Pankaj, Dec 23, 2026).
 *
 * It opens only by its link: never in listings, menus, the sitemap or search.
 * Saved as "Sales only"; archive it in Admin > Trips and the link stops too.
 */
import { TripContentSchema } from "@/lib/trip-model";

export const PAYMENT_TEST_SLUG = "payment-test-fbe842c0";

export function paymentTestContent() {
  return TripContentSchema.parse({
    title: "TEST: ₹1 payment check",
    destination: "Not a real trip",
    region: "India",
    theme: "Test",
    duration: "1N / 2D",
    summary: "For the YaadiGo team to check online payment. This is not a real trip.",
    days: [{ day: 1, title: "Payment check", detail: "Nothing happens on this trip. It only checks that booking and payment work." }],
    inclusions: ["Nothing. This is a test."],
    advanceAmount: 1,
    sharing: [{ id: "test", label: "Test", detail: "Test booking", delta: 0 }],
    pickups: [{ id: "none", city: "None", detail: "No pickup", delta: 0 }],
  });
}

/** One batch, 60 days after it is made, ₹1 a person. */
export function paymentTestBatch(today) {
  const on = (n) => new Date(Date.parse(`${today}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
  return { id: `${PAYMENT_TEST_SLUG}-1`, start: on(60), end: on(61), price: 1, capacity: 20, minToRun: 0, cutoffDays: 1 };
}
