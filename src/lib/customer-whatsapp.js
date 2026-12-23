import { contactFrom } from "@/lib/site-settings-shared";
import { whatsappLink } from "@/lib/crm/whatsapp-link";

/**
 * The message a traveller sends YaadiGo after booking or asking, typed for
 * them. Only what they told us themselves; blank lines are left out.
 */
export function customerMessage({ name, trip, when, travellers, reference, kind = "enquiry" }) {
  const what = trip || "a trip";
  const first = {
    booked: `Hi YaadiGo, I have booked ${what} and paid online.`,
    request: `Hi YaadiGo, I have requested seats on ${what}.`,
    waitlist: `Hi YaadiGo, I have joined the waitlist for ${what}.`,
    enquiry: trip ? `Hi YaadiGo, I have sent an enquiry about ${what}.` : "Hi YaadiGo, I have sent you an enquiry.",
  }[kind];
  return [
    first,
    reference ? `Booking: ${reference}` : null,
    when ? `When: ${when}` : null,
    travellers ? `Travellers: ${travellers}` : null,
    name ? `Name: ${name}` : null,
  ]
    .filter(Boolean)
    .join("\n");
}

/** The link, or null when no WhatsApp number is set in Site settings. */
export function customerWhatsappHref(settings, details) {
  const number = contactFrom(settings).whatsapp;
  return number ? whatsappLink(number, customerMessage(details)) : null;
}
