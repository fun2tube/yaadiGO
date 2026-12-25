import "server-only";

import { on } from "@/lib/crm/events";
import { register } from "@/lib/crm/notifications";
import { queueAgentWebhook } from "@/lib/partners/techyaadi";

/**
 * The CRM's wiring point.
 *
 * Subscribers have to be registered before the first event is emitted, and a
 * module only runs when something imports it — so a route that emits without
 * importing this would write the event and notify nobody, silently. Importing
 * `@/lib/crm` from every route that emits makes that impossible to forget.
 *
 * `registered` guards against double-registration: in development Next
 * re-evaluates modules on hot reload, and without it every reload would add
 * another copy of each handler and send duplicate notifications.
 */

let registered = false;

if (!registered) {
  register();
  // Agents' own systems (TechYaadi CRM) get each event about them, signed.
  on("*", queueAgentWebhook);
  // An amount that changed must not stay payable on a customer's quotation.
  for (const type of ["payment.received", "booking.cancelled", "booking.updated", "quotation.sent"]) {
    on(type, async (event) => {
      const { closeStaleLinks } = await import("@/lib/crm/quote-pay");
      await closeStaleLinks({ bookingId: event.bookingId, leadId: event.leadId });
    });
  }
  registered = true;
}

export { emit, listEvents, timelineFor } from "@/lib/crm/events";
