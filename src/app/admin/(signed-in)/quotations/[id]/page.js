import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { currentUser } from "@/lib/cms/auth";
import { getQuotation, listQuotations } from "@/lib/crm/quotations";
import { currentVersion, openDraft } from "@/lib/crm/quote-versions";
import { bookingForQuotation, openBookingForLead } from "@/lib/crm/convert";
import { getLead } from "@/lib/crm/leads";
import { userCan, QUOTE_STATUSES, TONE_CLASSES, money } from "@/lib/crm/schema";
import QuoteBuilder from "@/components/cms/quote-builder";
import QuoteActions from "@/components/cms/quote-actions";
import QuoteMoney from "@/components/cms/quote-money";
import QuoteVersions from "@/components/cms/quote-versions";
import QuoteToTrip from "@/components/cms/quote-to-trip";
import QuotePresentation from "@/components/cms/quote-presentation";
import { canProposeTrip } from "@/lib/cms/trip-from-quotation";
import { canSeeQuotation, quotationFor } from "@/lib/crm/scope";
import { defaultContent } from "@/lib/crm/quote-content";
import { openingText, withTripDetails } from "@/lib/crm/quote-view";
import { deskMoney } from "@/lib/crm/quote-pay";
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

  const info = shown ? null : ["sent", "approved"].includes(quotation.status) ? await deskMoney(quotation) : null;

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
            {shown ? `Quote for ${lead.name}` : quotation.title}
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
          · {shown ? lead.phone ?? lead.email : `${quotation.travellers} travellers · ${money(quotation.total)}`}
        </p>
      </header>

      {shown ? (
        <QuoteBuilder
          lead={lead}
          existing={{ ...shown.quotation, content: shown.content }}
          suggested={trips.suggested}
          had={current ? { version: current.version } : null}
          layout={{ quotation, content: { ...defaultContent(quotation), overview: openingText(quotation), ...(quotation.content ?? {}) } }}
          terms={{ schedule: shown.content.paymentSchedule ?? null }}
          resell={canProposeTrip(user) ? { canPublish: userCan(user, "catalogue.write") } : null}
        />
      ) : (
        <>
          <QuoteActions
            quotation={quotationFor(user, quotation)}
            canWrite={userCan(user, "quotations.write")}
            customer={{ name: lead?.name ?? "", phone: lead?.phone ?? "", email: lead?.email ?? "" }}
            current={current ? { id: current.id, version: current.version } : null}
            draft={draft && draft.id !== quotation.id ? { id: draft.id, version: draft.version } : null}
            nextVersion={Math.max(...siblings.map((q) => q.version), quotation.version) + 1}
            booking={
              live
                ? { id: userCan(user, "bookings.read") ? live.id : null, reference: live.reference, total: live.total }
                : quotation.status === "approved" && booking
                  ? { id: booking.id, reference: booking.reference, total: booking.total, over: booking.status === "completed", cancelled: booking.status === "cancelled" }
                  : null
            }
          >
            {userCan(user, "quotations.write") && (
              <details className="group/layout">
                <summary className="flex min-h-11 cursor-pointer list-none items-center justify-center rounded-xl border border-paper-line-strong text-[13.5px] font-bold text-paper-text">
                  Change photos and layout
                </summary>
                <div className="mt-2">
                  <QuotePresentation quotation={quotation} initialContent={{ ...defaultContent(quotation), overview: openingText(quotation), ...(quotation.content ?? {}) }} />
                </div>
              </details>
            )}
            {canProposeTrip(user) && <QuoteToTrip quotationId={quotation.id} canPublish={userCan(user, "catalogue.write")} />}
          </QuoteActions>

          {info && (
            <QuoteMoney
              quotation={{ id: quotation.id, title: quotation.title, token: quotation.token, status: quotation.status }}
              info={info}
              customer={{ name: lead?.name ?? "", phone: lead?.phone ?? "" }}
              canChange={userCan(user, "quotations.write")}
              canAsk={userCan(user, "bookings.read")}
            />
          )}

          <section className="mt-3 max-w-2xl rounded-2xl border border-paper-line bg-card p-4" aria-label="Price">
            {quotation.lines.map((line, i) => (
              <p key={i} className="flex justify-between gap-4 py-0.5 text-[14px] text-paper-text">
                <span className="min-w-0">
                  {line.label}
                  {line.perPerson ? <span className="text-paper-text-muted"> × {quotation.travellers}</span> : null}
                </span>
                <span className="shrink-0">{money(line.amount)}</span>
              </p>
            ))}
            {quotation.discount > 0 && (
              <p className="flex justify-between gap-4 py-0.5 text-[14px] text-paper-text-muted"><span>Discount</span><span>− {money(quotation.discount)}</span></p>
            )}
            <p className="flex justify-between gap-4 py-0.5 text-[14px] text-paper-text-muted"><span>GST {quotation.taxPercent}%</span><span>{money(quotation.tax)}</span></p>
            <p className="mt-1.5 flex justify-between gap-4 border-t border-paper-line pt-2 text-[16px] font-bold text-paper-text"><span>Total</span><span>{money(quotation.total)}</span></p>
          </section>
        </>
      )}

      {siblings.length > 1 && (
        <details className="group mt-3 max-w-2xl rounded-2xl border border-paper-line bg-card px-4">
          <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between text-[14px] font-bold text-paper-text">
            All {siblings.length} versions <span aria-hidden="true" className="text-[18px] text-paper-text-faint group-open:rotate-45">+</span>
          </summary>
          <div className="pb-4">
            <QuoteVersions quotations={siblings} currentId={quotation.id} />
          </div>
        </details>
      )}
    </>
  );
}
