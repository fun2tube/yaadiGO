import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { currentUser } from "@/lib/cms/auth";
import { getQuotation, listQuotations } from "@/lib/crm/quotations";
import { currentVersion, openDraft } from "@/lib/crm/quote-versions";
import { bookingForQuotation, openBookingForLead } from "@/lib/crm/convert";
import { getLead } from "@/lib/crm/leads";
import { userCan, BOOKING_STAGES, QUOTE_STATUSES, TONE_CLASSES, money } from "@/lib/crm/schema";
import QuoteBuilder from "@/components/cms/quote-builder";
import QuoteActions from "@/components/cms/quote-actions";
import QuoteVersions from "@/components/cms/quote-versions";
import QuoteToTrip from "@/components/cms/quote-to-trip";
import QuotePresentation from "@/components/cms/quote-presentation";
import { canProposeTrip } from "@/lib/cms/trip-from-quotation";
import { canSeeQuotation, quotationFor } from "@/lib/crm/scope";
import { defaultContent } from "@/lib/crm/quote-content";
import { openingText, withTripDetails } from "@/lib/crm/quote-view";
import { tripStartFor } from "@/lib/crm/quote-trip-search";

export const metadata = { title: "Quotation" };
export const dynamic = "force-dynamic";

export default async function QuotationPage({ params }) {
  const user = await currentUser();
  if (!userCan(user, "quotations.read")) redirect("/admin");

  const { id } = await params;
  const quotation = await getQuotation(id);
  if (!canSeeQuotation(user, quotation)) notFound();

  const [lead, siblings, live] = await Promise.all([
    getLead(quotation.leadId),
    listQuotations({ leadId: quotation.leadId }),
    openBookingForLead(quotation.leadId),
  ]);
  const current = currentVersion(siblings);
  const draft = openDraft(siblings);
  const booking = userCan(user, "bookings.read") ? await bookingForQuotation(id) : null;
  const stage = booking ? BOOKING_STAGES.find((x) => x.value === booking.status) ?? BOOKING_STAGES[0] : null;
  const meta = QUOTE_STATUSES.find((s) => s.value === quotation.status) ?? QUOTE_STATUSES[0];

  // A sent quotation is read-only. The price the customer approves has to be
  // the price they were shown, so revising means a new version rather than an
  // edit to the one in their inbox.
  const editable = quotation.status === "draft" && userCan(user, "quotations.write");
  // The builder opens on what the customer would get, days and photos that
  // come from the trip included, so nothing goes out that staff did not see.
  const [shown, trips] =
    editable && lead
      ? await Promise.all([
          withTripDetails(quotation, quotation.content ?? {}),
          tripStartFor({ ...lead, destination: quotation.destination || lead.destination }, { days: quotation.durationDays }),
        ])
      : [null, null];

  return (
    <>
      <header className="mb-4">
        <Link
          href="/admin/quotations"
          className="font-mono text-[11px] text-paper-text-faint hover:text-paper-text"
        >
          ← Quotations
        </Link>
        <div className="mt-1 flex flex-wrap items-center gap-2">
          <h1 className="font-display text-[24px] font-bold tracking-tight text-paper-text">
            {quotation.title}
          </h1>
          <span
            className={`rounded-md px-2 py-0.5 font-mono text-[10px] font-bold ${TONE_CLASSES[meta.tone]}`}
          >
            {meta.label}
          </span>
          <span className="font-mono text-[10.5px] text-paper-text-faint">
            v{quotation.version}
          </span>
        </div>
        <p className="mt-0.5 font-mono text-[11.5px] text-paper-text-faint">
          {lead && userCan(user, "leads.read") ? (
            <Link href={`/admin/leads/${lead.id}`} className="font-bold text-accent-deep underline">{lead.name}</Link>
          ) : (
            lead?.name ?? "—"
          )}{" "}
          · {quotation.travellers} travellers · {money(quotation.total)}
        </p>
        {booking && (
          <Link href={`/admin/bookings/${booking.id}`} className={`mt-2 inline-flex min-h-9 items-center rounded-lg px-3 text-[13px] font-bold ${TONE_CLASSES[stage.tone]}`}>
            {booking.status === "cancelled" ? `Booking ${booking.reference} cancelled` : `Booked: ${booking.reference} · ${stage.label}`} →
          </Link>
        )}
      </header>

      <QuoteActions
        quotation={quotationFor(user, quotation)}
        canWrite={userCan(user, "quotations.write")}
        customer={{ name: lead?.name ?? "", phone: lead?.phone ?? "", email: lead?.email ?? "" }}
        current={current ? { id: current.id, version: current.version } : null}
        draft={draft && draft.id !== quotation.id ? { id: draft.id, version: draft.version } : null}
        nextVersion={Math.max(...siblings.map((q) => q.version), quotation.version) + 1}
        booking={
          live
            ? { reference: live.reference, total: live.total }
            : quotation.status === "approved" && booking?.status === "completed"
              ? { reference: booking.reference, total: booking.total, over: true }
              : null
        }
      />

      {siblings.length > 1 && (
        <section className="mt-4">
          <h2 className="text-[13px] font-semibold text-paper-text-muted">All versions for {lead?.name ?? "this customer"}</h2>
          <div className="mt-2">
            <QuoteVersions quotations={siblings} currentId={quotation.id} />
          </div>
        </section>
      )}

      {userCan(user, "quotations.write") && (
        <details className="group mt-4">
          <summary className="flex cursor-pointer list-none items-center justify-between rounded-2xl border border-paper-line bg-card px-4 py-3.5 text-[14px] font-bold text-paper-text">
            Photos, hotels and layout <span aria-hidden="true" className="text-paper-text-faint group-open:rotate-45">+</span>
          </summary>
          <div className="mt-2">
            <QuotePresentation
              quotation={quotation}
              initialContent={{ ...defaultContent(quotation), overview: openingText(quotation), ...(quotation.content ?? {}) }}
              coverElsewhere={Boolean(shown)}
            />
          </div>
        </details>
      )}

      {editable && lead ? (
        <div className="mt-5">
          <QuoteBuilder lead={lead} existing={{ ...shown.quotation, content: shown.content }} suggested={trips.suggested} />
        </div>
      ) : (
        <div className="mt-5 rounded-2xl border border-paper-line bg-card p-4">
          <h2 className="font-mono text-[9.5px] uppercase tracking-[0.12em] text-paper-text-faint">
            Lines
          </h2>
          <div className="mt-2 flex flex-col gap-1.5">
            {quotation.lines.map((line, i) => (
              <div key={i} className="flex justify-between gap-4 text-[13.5px]">
                <span className="text-paper-text">
                  {line.label}
                  {line.perPerson ? (
                    <span className="ml-1.5 font-mono text-[10px] text-paper-text-faint">
                      per person
                    </span>
                  ) : null}
                </span>
                <span className="shrink-0 font-semibold text-paper-text">
                  {money(line.amount)}
                </span>
              </div>
            ))}
          </div>
          <div className="mt-3 flex justify-between border-t border-paper-line pt-3">
            <span className="font-bold text-paper-text">Total</span>
            <span className="font-display text-[18px] font-bold text-accent-deep">
              {money(quotation.total)}
            </span>
          </div>
        </div>
      )}

      {canProposeTrip(user) && (
        <QuoteToTrip quotationId={quotation.id} canPublish={userCan(user, "catalogue.write")} />
      )}
    </>
  );
}
