// The website's event list, shared by the browser tracker, the beacon's
// check (api/t) and the admin funnel. One list, so a name can't be sent that
// the beacon refuses, or counted under two spellings.

/** The booking funnel, in order. Admin shows visits that reached each step. */
export const FUNNEL_STEPS = [
  { name: "trip_viewed", label: "Viewed a trip" },
  { name: "date_picked", label: "Picked a date" },
  { name: "seats_picked", label: "Picked seats" },
  { name: "checkout_started", label: "Started checkout" },
  { name: "booking_paid", label: "Paid" },
];

/** Everything else worth counting. */
export const OTHER_EVENTS = [
  { name: "enquiry_submitted", label: "Sent an enquiry" },
  { name: "corporate_brief_sent", label: "Sent a corporate brief" },
  { name: "chat_started", label: "Started a Yaadi chat" },
  { name: "share_clicked", label: "Shared a trip" },
  { name: "coupon_applied", label: "Applied a coupon" },
  { name: "trip_saved", label: "Saved a trip" },
  { name: "exit_nudge_shown", label: "Saw the leaving-page note" },
  { name: "exit_nudge_clicked", label: "Tapped the leaving-page note" },
  { name: "seats_note_clicked", label: "Tapped the seats-left note" },
  { name: "whatsapp_clicked", label: "Tapped WhatsApp" },
  { name: "call_clicked", label: "Tapped call" },
  { name: "email_clicked", label: "Tapped email" },
  { name: "outbound_clicked", label: "Left for another site" },
];

export const EVENT_NAMES = [...FUNNEL_STEPS, ...OTHER_EVENTS].map((e) => e.name);

export function eventLabel(name) {
  return [...FUNNEL_STEPS, ...OTHER_EVENTS].find((e) => e.name === name)?.label ?? name;
}

/**
 * The same moment under each ad platform's own name, so GA4 and Meta read it
 * as a conversion without extra setup in their dashboards.
 */
export const PLATFORM_NAMES = {
  trip_viewed: { ga: "view_item", meta: "ViewContent" },
  checkout_started: { ga: "begin_checkout", meta: "InitiateCheckout" },
  booking_paid: { ga: "purchase", meta: "Purchase" },
  enquiry_submitted: { ga: "generate_lead", meta: "Lead" },
  share_clicked: { ga: "share", meta: null },
  trip_saved: { ga: "add_to_wishlist", meta: "AddToWishlist" },
};
