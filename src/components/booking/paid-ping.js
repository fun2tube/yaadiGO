"use client";

import { useEffect } from "react";
import { track } from "@/lib/analytics/track";

/**
 * Tells the browser's tags (GA4 purchase, Meta Purchase) about a paid
 * booking once, from the ticket page the traveller lands on after paying.
 * The server already logged it and sent it to Meta, so this goes with the
 * same event id (`booking-<id>`) and Meta counts it once. Only fires within
 * a day of the payment, so an old ticket opened again is not a new sale.
 */
export default function PaidPing({ bookingId, trip, value, paidAt }) {
  useEffect(() => {
    if (!bookingId) return;
    if (paidAt && Date.now() - Date.parse(paidAt) > 24 * 60 * 60 * 1000) return;
    const key = `yg_paid_${bookingId}`;
    try {
      if (localStorage.getItem(key)) return;
      localStorage.setItem(key, "1");
    } catch {
      // Storage blocked: GA4 still drops a repeat by its transaction id.
    }
    // The tags load after the cookie answer, so give them a moment.
    const t = setTimeout(() => {
      track(
        "booking_paid",
        { transaction_id: String(bookingId), trip, value, currency: "INR" },
        { conversion: { eventId: `booking-${bookingId}` } },
      );
    }, 1500);
    return () => clearTimeout(t);
  }, [bookingId, trip, value, paidAt]);
  return null;
}
