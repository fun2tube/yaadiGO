import { z } from "zod";
import { authorise } from "@/lib/cms/auth";
import "@/lib/crm";
import { getRecord, updateRecord } from "@/lib/cms/records";
import { BOOKINGS, getBookingFor } from "@/lib/cms/bookings";
import { ledgerFor } from "@/lib/crm/payments";
import { createPaymentLink, createPaymentQr, razorpayConfigured } from "@/lib/crm/razorpay";
import { emit } from "@/lib/crm/events";
import { closeQuoteLinks } from "@/lib/crm/quote-pay";
import { bookingHoldsSeats } from "@/lib/crm/schema";

/**
 * "Send a payment link" — the single action that closes a sale.
 *
 * The salesperson says an amount or takes the default, and the customer gets a
 * UPI link on WhatsApp while they are still on the call. The webhook does the
 * rest.
 */

export const dynamic = "force-dynamic";

const Schema = z.object({
  bookingId: z.string().min(1).max(80),
  // Omitted means "whatever is still owed", which is what is wanted almost
  // every time and is one less number to get wrong under time pressure.
  amount: z.number().min(1).max(100000000).optional(),
  kind: z.enum(["advance", "instalment", "balance"]).optional(),
  expiresInDays: z.number().int().min(1).max(30).optional(),
  // "qr": a single-use UPI QR for the same amount, matched the same way.
  via: z.enum(["link", "qr"]).optional(),
});

export async function POST(request) {
  const { user, denied } = await authorise("bookings.write");
  if (denied) return denied;

  if (!(await razorpayConfigured())) {
    return Response.json(
      { message: "Razorpay is not set up. Add the keys in Admin → Site settings → Payments." },
      { status: 503 }
    );
  }

  const parsed = Schema.safeParse(await request.json().catch(() => ({})));
  if (!parsed.success) {
    return Response.json({ message: "That didn't look right." }, { status: 400 });
  }

  const { bookingId, kind, expiresInDays } = parsed.data;
  const booking = await getRecord(BOOKINGS, bookingId);
  if (!booking) return Response.json({ message: "No such booking." }, { status: 404 });

  if (!(await getBookingFor(user, bookingId))) {
    return Response.json({ message: "No such booking." }, { status: 404 });
  }

  if (booking.status === "cancelled") {
    return Response.json({ message: "This booking is cancelled. Reopen it before asking for money." }, { status: 409 });
  }

  // A website seat request nobody has confirmed: confirming is what holds the
  // seats, and a customer who pays first could be paying for a seat the batch
  // no longer has.
  if (booking.departureId && !bookingHoldsSeats(booking.status)) {
    return Response.json(
      { message: "Confirm this booking first — that holds the seats — then send the link." },
      { status: 409 }
    );
  }

  // One way to pay at a time: the link their quotation page opened goes first.
  const page = await closeQuoteLinks(bookingId);
  if (page.paid) return Response.json({ message: "They have just paid on their quotation. Reload to see it." }, { status: 409 });
  if (page.failed) return Response.json({ message: "Razorpay didn't answer. Try again in a minute." }, { status: 502 });

  const ledger = await ledgerFor(bookingId);
  const outstanding = ledger?.outstanding ?? booking.total ?? 0;

  // Checked on the BOOKING, before the requested amount is even considered.
  // An earlier version only compared amount against outstanding, so passing an
  // explicit amount on a fully paid booking — where outstanding is 0 — skipped
  // the guard entirely and would have sent a second link to someone who had
  // already paid in full.
  if (outstanding <= 0) {
    return Response.json(
      { message: "This booking is paid in full. Nothing is outstanding." },
      { status: 409 }
    );
  }

  const amount = parsed.data.amount ?? outstanding;
  if (amount <= 0) {
    return Response.json({ message: "Enter an amount to collect." }, { status: 400 });
  }

  // Asking for more than is owed is almost always a typo, and a customer who
  // overpays has to be refunded by hand at our cost.
  if (amount > outstanding) {
    return Response.json(
      {
        message: `Only ₹${outstanding.toLocaleString("en-IN")} is outstanding. Send that, or record an overpayment deliberately.`,
      },
      { status: 409 }
    );
  }

  if (parsed.data.via === "qr") {
    const made = await createPaymentQr({
      booking,
      amount,
      kind: kind ?? (ledger?.collected > 0 ? "balance" : "advance"),
      expiresInDays,
    });
    if (made.error) return Response.json({ message: made.error }, { status: 502 });
    // Kept on the booking so the desk can see it and the webhook can mark it closed.
    await updateRecord(BOOKINGS, bookingId, {
      paymentQrs: [...(booking.paymentQrs ?? []), { ...made.qr, sentAt: new Date().toISOString() }],
    });
    return Response.json({ qr: made.qr });
  }

  const result = await createPaymentLink({
    booking,
    amount,
    kind: kind ?? (ledger?.collected > 0 ? "balance" : "advance"),
    expiresInDays,
  });
  if (result.error) return Response.json({ message: result.error }, { status: 502 });

  // Kept on the booking so the link can be resent without making a second one,
  // and so the desk can see one was already sent rather than sending a third.
  await updateRecord(BOOKINGS, bookingId, {
    paymentLinks: [...((await getRecord(BOOKINGS, bookingId))?.paymentLinks ?? []), { ...result.link, sentAt: new Date().toISOString() }],
  });

  // The event spine fans this out to the customer on WhatsApp and email. This
  // route does not message anyone itself — subscribers do, which is why a new
  // channel never means editing this file.
  await emit(
    "payment.link.sent",
    {
      customerName: booking.name,
      customerEmail: booking.email,
      customerPhone: booking.phone,
      title: booking.tripTitle,
      url: result.link.url,
      summary: `₹${amount.toLocaleString("en-IN")} ${result.link.kind} link sent`,
      customerMessage: `Here is your secure payment link for ${booking.tripTitle} — ₹${amount.toLocaleString(
        "en-IN"
      )}. Pay by UPI, card or net banking: ${result.link.url}`,
    },
    {
      bookingId,
      leadId: booking.leadId ?? null,
      ownerId: booking.salesOwnerId ?? user.id,
      amount,
    }
  );

  return Response.json({ link: result.link });
}
