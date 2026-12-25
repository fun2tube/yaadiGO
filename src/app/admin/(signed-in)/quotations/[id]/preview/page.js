import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { currentUser } from "@/lib/cms/auth";
import { getQuotation } from "@/lib/crm/quotations";
import { customerContent, withTripDetails } from "@/lib/crm/quote-view";
import { canSeeQuotation } from "@/lib/crm/scope";
import { userCan } from "@/lib/crm/schema";
import { getLead } from "@/lib/crm/leads";
import { PRACTICE_SOURCE } from "@/lib/crm/practice-shared";
import { payPanel } from "@/lib/crm/quote-pay";
import QuoteDecision from "@/components/cms/quote-decision";
import QuoteSendButton from "@/components/cms/quote-send";
import QuotationDocument from "@/components/quote/templates";

export const metadata = { title: "Preview quotation" };
export const dynamic = "force-dynamic";

/**
 * The customer's document, for staff, at any stage.
 *
 * "Preview what the customer sees" used to open the customer link
 * `/q/<token>` — which refuses drafts by design, and a draft is exactly when a
 * salesperson previews. So the button 404'd every time it mattered (reported
 * 2026-10-14). This page renders the same template and content behind the
 * staff session; the customer link keeps refusing drafts.
 */
export default async function QuotationPreviewPage({ params }) {
  const user = await currentUser();
  if (!userCan(user, "quotations.read")) redirect("/admin");

  const { id } = await params;
  const quotation = await getQuotation(id);
  if (!canSeeQuotation(user, quotation)) notFound();

  const shown = await withTripDetails(quotation, await customerContent(quotation));
  const content = shown.content;
  const draft = quotation.status === "draft";
  const panel = ["draft", "sent", "approved"].includes(quotation.status) ? await payPanel(draft ? { ...quotation, status: "sent" } : quotation, content) : null;
  const lead = await getLead(quotation.leadId);
  const canSend = draft && Boolean(lead) && userCan(user, "quotations.write");

  return (
    <>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-[17px] font-bold text-paper-text">What {lead?.name ?? "the customer"} {draft ? "will see" : "sees"}</h1>
        <Link href={`/admin/quotations/${quotation.id}`} className="flex h-10 items-center rounded-xl border border-paper-line-strong px-4 text-[13.5px] font-bold text-paper-text">
          ← {canSend ? "Back to change it" : "Back"}
        </Link>
      </div>
      {!draft && quotation.token && quotation.sentAt && (
        <p className="mb-3 text-[13px]">
          <a href={`/q/${quotation.token}`} target="_blank" rel="noopener noreferrer" className="font-bold text-accent-deep">
            Open their own link ↗
          </a>
        </p>
      )}

      <div className="rounded-2xl border border-paper-line bg-paper px-4 py-6 sm:px-8">
        <QuotationDocument quotation={shown.quotation} content={content}>
          {/* Shown, not usable: only the customer's own link answers and pays. */}
          {panel && <QuoteDecision token="" state={panel.state} preview />}
        </QuotationDocument>
      </div>

      {canSend && (
        <div className="sticky bottom-[76px] z-10 mt-3 rounded-2xl border border-paper-line-strong bg-card/95 p-3 shadow-lg shadow-ink/10 backdrop-blur lg:bottom-4">
          <QuoteSendButton id={quotation.id} customer={{ name: lead.name, phone: lead.phone ?? "", email: lead.email ?? "", practice: lead.source === PRACTICE_SOURCE }} />
        </div>
      )}
    </>
  );
}
