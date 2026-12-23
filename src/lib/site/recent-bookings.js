import "server-only";

import { and, desc, gt, ne, sql } from "drizzle-orm";
import { getDb } from "@/db";
import { bookings } from "@/db/schema";
import { PAYMENT_TEST_SLUG } from "@/lib/vendors/payment-test";
import { tickerLines } from "@/lib/site/ticker-shared";

/** Ticker lines from real paid bookings in the window, or null (see ticker-shared.js). */
export async function bookingsTicker(ticker) {
  if (!ticker?.on) return null;
  const db = getDb();
  if (!db) return null;
  const days = Math.min(90, Math.max(1, Math.trunc(Number(ticker.windowDays)) || 1));
  try {
    const rows = await db
      .select({
        name: bookings.name,
        tripTitle: bookings.tripTitle,
        tripSlug: bookings.tripSlug,
        travellers: bookings.travellers,
        pickup: bookings.pickup,
        createdAt: bookings.createdAt,
      })
      .from(bookings)
      .where(
        and(
          gt(bookings.collectedPaise, 0),
          ne(bookings.status, "cancelled"),
          ne(bookings.tripSlug, PAYMENT_TEST_SLUG),
          gt(bookings.createdAt, sql`now() - make_interval(days => ${days})`),
        ),
      )
      .orderBy(desc(bookings.createdAt))
      .limit(20);
    return tickerLines(rows, ticker);
  } catch {
    return null;
  }
}
