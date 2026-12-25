import { z } from "zod";
import "@/lib/crm";
import { authorise } from "@/lib/cms/auth";
import { addBookingNote, getBookingFor, setBookingStatus } from "@/lib/cms/bookings";
import { updateRecord } from "@/lib/cms/records";
import { syncLeadWithBookings } from "@/lib/crm/lead-sync";
import { userCan } from "@/lib/crm/schema";
import { plainDate } from "@/lib/plain-date";

export const dynamic = "force-dynamic";

const Schema = z.object({
  id: z.string().min(1).max(80),
  departureStart: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Choose a date.").optional(),
  status: z.enum(["in-progress", "completed"]).optional(),
  note: z.string().trim().min(1).max(2000).optional(),
});

/**
 * The trip side of a booking: its date, a note, and "they have left" / "they
 * are back". Sales and operations both do these. Before this, a custom trip
 * whose date was agreed after the quotation sat under "No travel dates yet"
 * with nowhere to put the date, and operations could not close a trip they ran.
 */
export async function PATCH(request) {
  const { user, denied } = await authorise(null);
  if (denied) return denied;
  if (!userCan(user, "bookings.write") && !userCan(user, "services.write")) {
    return Response.json({ message: "Your account does not have access to that." }, { status: 403 });
  }

  const parsed = Schema.safeParse(await request.json().catch(() => ({})));
  if (!parsed.success) return Response.json({ message: parsed.error.issues[0]?.message ?? "That didn't look right." }, { status: 400 });
  const { id, departureStart, status, note } = parsed.data;

  const booking = await getBookingFor(user, id);
  if (!booking) return Response.json({ message: "No such booking." }, { status: 404 });
  const by = user.name ?? user.email ?? "the desk";

  if (departureStart) {
    if (booking.departureId) return Response.json({ message: "This is a group date. Change it under Departures." }, { status: 409 });
    if (["cancelled", "completed"].includes(booking.status)) return Response.json({ message: "This trip is closed." }, { status: 409 });
    const label = plainDate(departureStart);
    await updateRecord("bookings", id, { departureStart, departureLabel: label });
    return Response.json({ booking: await addBookingNote(id, `Travel date set to ${label} by ${by}.`) });
  }

  if (status) {
    const from = status === "in-progress" ? ["confirmed", "part-paid", "paid"] : ["confirmed", "part-paid", "paid", "in-progress"];
    if (!from.includes(booking.status)) return Response.json({ message: "Confirm this booking first." }, { status: 409 });
    const result = await setBookingStatus(id, status, { note: `${status === "completed" ? "Trip finished" : "Travelling"}, marked by ${by}.` });
    if (!result.ok) return Response.json({ message: result.message }, { status: 409 });
    await syncLeadWithBookings(booking.leadId, { actor: user });
    return Response.json({ booking: result.booking });
  }

  if (note) return Response.json({ booking: await addBookingNote(id, `${note} (${by})`) });
  return Response.json({ message: "Nothing to change." }, { status: 400 });
}
