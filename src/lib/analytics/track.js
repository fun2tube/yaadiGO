"use client";

import { useActionState, useEffect, useRef } from "react";

/** Send a website event (names in lib/analytics/funnel.js). Never throws. */
export function track(name, props = {}, options) {
  try {
    if (typeof window !== "undefined" && typeof window.ygTrack === "function") window.ygTrack(name, props, options);
  } catch {
    // Analytics must never break the page.
  }
}

/**
 * useActionState for the enquiry forms, plus the "Lead" event for the
 * browser's tags once the server has saved it.
 */
export function useEnquiryAction(action) {
  const result = useActionState(action, { status: "idle" });
  const [state] = result;
  const sent = useRef(null);
  useEffect(() => {
    const conversion = state?.conversion;
    if (state?.status === "success" && conversion?.eventId && sent.current !== conversion.eventId) {
      sent.current = conversion.eventId;
      track("enquiry_submitted", {}, { conversion });
    }
  }, [state]);
  return result;
}
