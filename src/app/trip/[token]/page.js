import Link from "next/link";
import { notFound } from "next/navigation";
import { getTicket, testPaymentsOn } from "@/lib/marketplace/checkout";
import { CHECKOUT_MINUTES, policyFor, todayInIndia } from "@/lib/marketplace/checkout-shared";
import { getAgent } from "@/lib/partners/agents";
import {
  balanceDueOn,
  formatRupees,
  policyById,
  policyLines,
} from "@/lib/partners/offers-shared";
import TicketLive from "@/components/booking/ticket-live";
import PaidPing from "@/components/booking/paid-ping";
import ReviewForm from "@/components/reviews/review-form";
import { reviewForBooking } from "@/lib/reviews";
import { tripEnded } from "@/lib/reviews/shared";
import { getCoupon, getDeals, referralCodeFor } from "@/lib/offers";
import { DEAL_LABELS } from "@/lib/offers/shared";
import "@/lib/crm";
import { checkCheckout } from "@/lib/crm/razorpay-check";
import CancelTrip from "@/components/booking/cancel-trip";
import { cancelQuote } from "@/lib/crm/cancel";
import { openCancelRequest, refundOwed } from "@/lib/crm/cancel-shared";
import { paymentsFor } from "@/lib/crm/payments";
import WhatsAppConfirm from "@/components/whatsapp-confirm";
import { getSiteSettings } from "@/lib/cms/site-settings";
import { customerWhatsappHref } from "@/lib/customer-whatsapp";
import { CheckIcon } from "@/components/icons";

export const dynamic = "force-dynamic";

/**
 * A traveller's booking, at its own unguessable address.
 *
 * No sign-in: the token is the key, like the quotation links under /q. It is
 * one person's booking, so it is kept off search engines.
 */
export const metadata = {
  title: "Your booking",
  robots: { index: false, follow: false },
};

const dayMonth = (iso) =>
  iso
    ? new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-IN", {
        day: "numeric",
        month: "short",
        year: "numeric",
        timeZone: "UTC",
      })
    : "";

const HEADLINES = {
  paying: { tone: "bg-sun-soft text-warn", label: "Waiting for payment" },
  confirmed: { tone: "bg-accent-soft text-accent-deep", label: "Confirmed" },
  expired: {
    tone: "bg-paper-dim text-paper-text-muted",
    label: "Payment window closed",
  },
  review: {
    tone: "bg-sun-soft text-warn",
    label: "Paid, we're sorting your seats",
  },
  cancelled: { tone: "bg-paper-dim text-paper-text-muted", label: "Cancelled" },
};

export default async function TicketPage({ params, searchParams }) {
  const { token } = await params;
  const { pay } = await searchParams;
  let ticket = await getTicket(token);
  if (!ticket) notFound();
  // Back from paying: ask Razorpay now rather than wait for its message.
  if (["paying", "expired"].includes(ticket.state)) {
    const found = await checkCheckout(ticket.hold).catch((error) => {
      console.error("[ticket] payment check failed", error?.message ?? error);
      return { recorded: 0 };
    });
    if (found.recorded > 0) ticket = await getTicket(token);
  }

  const { hold, booking, tour, departure, state } = ticket;
  // The traveller's own invite code, shown only while invites are switched on.
  const deals = state === "confirmed" ? await getDeals() : null;
  const canReview = state === "confirmed" && tripEnded(departure);
  const myReview = canReview ? await reviewForBooking(booking.id) : null;
  const invite = deals?.referral.on && hold.bookingId ? await getCoupon(referralCodeFor(hold.bookingId)) : null;
  const agent = hold.agentId
    ? await getAgent(hold.agentId).catch(() => null)
    : null;
  const policy = policyById(policyFor(departure));
  const due = balanceDueOn(booking.departureStart, policyFor(departure));
  // Booked close to the trip: the usual date has gone by already.
  const dueOn = due && due >= todayInIndia() ? due : null;
  const quote = state === "confirmed" ? await cancelQuote(booking) : null;
  const asked = state === "confirmed" ? openCancelRequest(booking) : null;
  const declined = state === "confirmed" && !asked ? booking.cancellation?.declineNote : null;
  const cancellation = state === "cancelled" ? booking.cancellation ?? null : null;
  const owed = cancellation ? refundOwed(booking, await paymentsFor(booking.id)) : 0;
  const head = HEADLINES[state];
  const paid = (booking.collected ?? 0) > 0;
  const whatsapp =
    state === "confirmed"
      ? customerWhatsappHref(await getSiteSettings(), {
          kind: "booked",
          name: booking.name,
          trip: booking.tripTitle,
          when: booking.departureLabel,
          travellers: booking.travellers,
          reference: booking.reference,
        })
      : null;

  return (
    <main className="mx-auto w-full max-w-md px-4 pb-32 pt-6 sm:pt-10">
      {paid && hold.convertedAt && (
        <PaidPing
          bookingId={booking.id}
          trip={hold.tripSlug}
          value={(booking.collected ?? 0) - (hold.offerRecordedAt ? hold.discount ?? 0 : 0)}
          paidAt={hold.convertedAt}
        />
      )}
      <div className="flex items-center justify-between">
        <span
          className={`rounded-full px-3 py-1 text-[12px] font-bold ${head.tone}`}
        >
          {head.label}
        </span>
        <Link
          href="/my-trips"
          className="text-[12.5px] font-semibold text-paper-text-muted hover:text-paper-text"
        >
          My trips
        </Link>
      </div>

      <h1 className="mt-4 font-display text-[26px] font-bold leading-tight text-paper-text">
        {booking.tripTitle}
      </h1>
      <p className="mt-1 text-[14px] text-paper-text-muted">
        {booking.departureLabel}
      </p>

      {/* The ticket itself: one card, the code big enough to read out on a call. */}
      <section className="mt-5 overflow-hidden rounded-3xl border border-paper-line bg-card shadow-xl shadow-ink/5">
        <div className="flex items-end justify-between gap-3 px-5 pb-4 pt-5">
          <div>
            <span className="eyebrow text-paper-text-faint">Booking code</span>
            <p className="mt-1 font-mono text-[26px] font-bold tracking-wider text-paper-text">
              {booking.reference}
            </p>
          </div>
          {state === "confirmed" && (
            <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-accent text-white">
              <CheckIcon size={20} />
            </span>
          )}
        </div>
        <div className="relative border-t border-dashed border-paper-line-strong">
          <span
            className="absolute -left-3 -top-3 h-6 w-6 rounded-full bg-paper"
            aria-hidden="true"
          />
          <span
            className="absolute -right-3 -top-3 h-6 w-6 rounded-full bg-paper"
            aria-hidden="true"
          />
        </div>
        <dl className="grid grid-cols-2 gap-x-4 gap-y-3 px-5 py-4 text-[13px]">
          <div>
            <dt className="text-paper-text-faint">Travellers</dt>
            <dd className="font-semibold text-paper-text">
              {booking.travellers}
            </dd>
          </div>
          <div>
            <dt className="text-paper-text-faint">Room</dt>
            <dd className="font-semibold text-paper-text">{booking.sharing}</dd>
          </div>
          <div>
            <dt className="text-paper-text-faint">Joining from</dt>
            <dd className="font-semibold text-paper-text">{booking.pickup}</dd>
          </div>
          <div>
            <dt className="text-paper-text-faint">Booked by</dt>
            <dd className="truncate font-semibold text-paper-text">
              {booking.name}
            </dd>
          </div>
        </dl>
        <dl className="flex flex-col gap-2 border-t border-paper-line bg-paper-dim/60 px-5 py-4 text-[13px]">
          <div className="flex justify-between">
            <dt className="text-paper-text-muted">Trip total{hold.agentId ? "" : ", GST included"}</dt>
            <dd className="font-semibold text-paper-text">
              {formatRupees(booking.total)}
            </dd>
          </div>
          {hold.discount > 0 && (
            <div className="flex justify-between">
              <dt className="text-paper-text-muted">{DEAL_LABELS[hold.couponCode] ?? `Code ${hold.couponCode}`}</dt>
              <dd className="font-semibold text-accent-deep">−{formatRupees(hold.discount)}</dd>
            </div>
          )}
          <div className="flex justify-between">
            <dt className="text-paper-text-muted">
              {paid ? "Paid" : "Booking amount"}
            </dt>
            <dd className="font-semibold text-paper-text">
              {formatRupees(paid ? (booking.collected ?? 0) - (hold.offerRecordedAt ? hold.discount ?? 0 : 0) : (booking.advance ?? 0) - (hold.discount ?? 0))}
            </dd>
          </div>
          {state !== "cancelled" && <div className="flex justify-between">
            <dt className="text-paper-text-muted">
              Balance{agent ? `, to ${agent.businessName}` : ""}
              {dueOn ? `, by ${dayMonth(dueOn)}` : ", before the trip"}
            </dt>
            <dd className="font-semibold text-paper-text">
              {formatRupees(
                Math.max(
                  0,
                  (booking.total ?? 0) -
                    (paid ? (booking.collected ?? 0) : (booking.advance ?? 0)),
                ),
              )}
            </dd>
          </div>}
        </dl>
      </section>

      <div className="mt-5">
        {state === "paying" && (
          <TicketLive
            token={token}
            expiresAt={hold.expiresAt}
            payUrl={hold.payUrl}
            amountLabel={formatRupees((hold.payInFull ? booking.total : booking.advance) - (hold.discount ?? 0))}
            testPay={pay === "test" && testPaymentsOn()}
          />
        )}
        {state === "confirmed" && (
          <p className="rounded-2xl bg-accent-soft px-4 py-3 text-[13.5px] leading-relaxed text-accent-deep">
            Your seats are booked.{" "}
            {agent
              ? `${agent.businessName} runs this trip and`
              : "The trip team"}{" "}
            will call you on {booking.phone} before departure with the meeting
            point and kit list.
          </p>
        )}
        {asked && (
          <p className="mt-3 rounded-2xl bg-sun-soft px-4 py-3 text-[13.5px] leading-relaxed text-paper-text">
            You asked to cancel. We will check it and reply. Your booking stays until then.
          </p>
        )}
        {declined && (
          <p className="mt-3 rounded-2xl bg-paper-dim px-4 py-3 text-[13.5px] leading-relaxed text-paper-text">
            About your request to cancel: {declined} Your booking stays as it is.
          </p>
        )}
        <WhatsAppConfirm href={whatsapp} label="Confirm on WhatsApp" className="mt-3" />
        {canReview && (
          <div className="mt-3">
            <ReviewForm token={token} existing={myReview ? { rating: myReview.rating, text: myReview.text } : null} />
          </div>
        )}
        {state === "confirmed" && invite && (
          <p className="mt-3 rounded-2xl bg-[#ffb21f]/25 px-4 py-3 text-[13.5px] leading-relaxed text-[#00390a]">
            Bring the squad: share <span className="font-mono font-bold">{invite.code}</span>. A friend who books with it gets {deals.referral.type === "percent" ? `${deals.referral.amount}%` : formatRupees(deals.referral.amount)} off.
          </p>
        )}
        {state === "expired" && (
          <div className="flex flex-col gap-3">
            <p className="text-[13.5px] leading-relaxed text-paper-text-muted">
              The {CHECKOUT_MINUTES} minutes to pay ran out, so the seats went
              back on sale. Nothing was charged.
            </p>
            {tour && (
              <Link
                href={`/group-tours/${tour.slug}#book`}
                className="rounded-2xl bg-accent px-6 py-4 text-center text-[15px] font-bold text-white"
              >
                Book again
              </Link>
            )}
          </div>
        )}
        {state === "cancelled" && (
          <p className="rounded-2xl bg-paper-dim px-4 py-3 text-[13.5px] leading-relaxed text-paper-text">
            This booking is cancelled.{" "}
            {owed > 0
              ? `${formatRupees(owed)} will come back to the account you paid from.`
              : cancellation?.refund > 0
                ? `We have sent back ${formatRupees(cancellation.refund)}. Your bank can take a few days to show it.`
                : cancellation?.keep > 0
                  ? "Under the policy for this date, no refund is due."
                  : ""}
          </p>
        )}
        {state === "review" && (
          <p className="rounded-2xl bg-sun-soft px-4 py-3 text-[13.5px] leading-relaxed text-paper-text">
            Your payment came in after the seats were released, and this date
            has since filled. We&apos;ll call you on {booking.phone} to move you
            to another date or refund the full amount.
          </p>
        )}
      </div>

      {policy && !["expired", "cancelled"].includes(state) && (
        <section className="mt-6">
          <h2 className="text-[13px] font-bold text-paper-text">
            If plans change ({policy.label} policy)
          </h2>
          <ul className="mt-2 flex flex-col gap-1.5">
            {policyLines(policy).map((line) => (
              <li
                key={line}
                className="text-[12.5px] leading-relaxed text-paper-text-muted"
              >
                {line}
              </li>
            ))}
          </ul>
          {!asked && quote && quote.refund !== null && quote.days >= 1 && (
            <CancelTrip token={token} paid={quote.paid} refund={quote.refund} share={quote.share} before={quote.before} charge={quote.charge} agentName={agent?.businessName ?? null} />
          )}
        </section>
      )}
    </main>
  );
}
