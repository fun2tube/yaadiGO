import { notFound } from "next/navigation";
import Link from "next/link";
import { getByToken, newerVersionOf } from "@/lib/crm/quotations";
import { CONTACT } from "@/lib/site";
import "@/lib/crm";
import { customerContent, withTripDetails } from "@/lib/crm/quote-view";
import { payPanel } from "@/lib/crm/quote-pay";
import QuotationDocument from "@/components/quote/templates";
import { money } from "@/lib/crm/schema";
import QuoteDecision from "@/components/cms/quote-decision";
import PdfDownloadButton from "@/components/pdf-download-button";

export const dynamic = "force-dynamic";

/**
 * The customer's copy.
 *
 * No session: the token IS the authorisation, which is why it is 24 random
 * bytes and why a draft's link does not resolve. Kept off search engines —
 * this is one person's pricing, not a page.
 */
export const metadata = { robots: { index: false, follow: false } };

export default async function CustomerQuotationPage({ params, searchParams }) {
  const { token } = await params;
  const back = (await searchParams)?.paid === "1";
  const q = await getByToken(token);
  if (!q) notFound();

  // Content and the named owner — shared with the PDF (lib/crm/quote-view.js).
  const shown = await withTripDetails(q, await customerContent(q));
  const content = shown.content;
  const panel = ["sent", "approved"].includes(q.status) ? await payPanel(q, content, { look: back }) : null;
  // Customers keep the first message and open that link weeks later. An old
  // one says so and leads to the version that counts.
  const newer = panel?.newer ?? (await newerVersionOf(q));

  return (
    <main className="mx-auto max-w-3xl px-5 py-8 sm:px-8 sm:py-12 print:max-w-none print:px-0 print:py-0">
      <div className="no-print mb-4 flex items-center justify-between gap-3">
        {/* The plan is long. Somebody who has decided should not have to hunt for the button. */}
        {panel && !panel.newer && panel.state.due > 0 ? (
          <a href="#answer" className="flex min-h-11 items-center rounded-xl bg-accent px-4 text-[14px] font-bold text-white">
            {q.status === "sent" ? "Approve or ask for changes" : panel.state.why || (back && panel.state.unsettled) ? "Your booking" : `Pay ${money(panel.state.suggest)}`}
          </a>
        ) : <span />}
        {/* A real file from the server, not the print dialog — see
            docs/design/pdf-downloads.md. */}
        <PdfDownloadButton
          href={`/api/q/${token}/pdf`}
          filename="YaadiGo-Quotation.pdf"
          className="rounded-xl border border-paper-line-strong px-3.5 py-2 text-[12.5px] font-semibold text-paper-text-muted transition-colors hover:border-accent hover:text-paper-text"
        />
      </div>

      {(q.status === "superseded" || panel?.newer) && (
        <div className="no-print mb-5 rounded-2xl border border-accent/40 bg-accent/5 p-5">
          <p className="text-[15px] font-bold text-paper-text">This is an older version of your quotation.</p>
          {newer ? (
            <Link href={`/q/${newer.token}`} className="mt-3 flex items-center justify-center rounded-xl bg-accent px-5 py-3.5 text-[15px] font-bold text-white sm:inline-flex">
              Open the latest version
            </Link>
          ) : (
            <p className="mt-1 text-[13px] leading-relaxed text-paper-text-muted">We are preparing a new one and will send it to you.</p>
          )}
        </div>
      )}
      {q.status === "expired" && (
        <div className="no-print mb-5 rounded-2xl border border-warn/40 bg-warn/10 p-5">
          <p className="text-[15px] font-bold text-paper-text">This price has expired.</p>
          <p className="mt-1 text-[13px] leading-relaxed text-paper-text-muted">
            Call or message us{CONTACT.phone ? ` on ${CONTACT.phone}` : ""} and we&apos;ll send you a fresh one.
          </p>
        </div>
      )}

      <QuotationDocument quotation={shown.quotation} content={content}>
        {/* The key starts the box again on the new figures once money arrives. */}
        {panel && <QuoteDecision key={panel.state.collected} token={token} state={panel.state} checking={back && panel.state.unsettled} cameBack={back} />}

        {q.status === "rejected" && (
          <div className="mt-7 rounded-2xl border border-paper-line bg-paper-dim p-5">
            <p className="text-[15px] font-bold text-paper-text">You asked us to change this.</p>
            <p className="mt-1 text-[14px] leading-relaxed text-paper-text-muted">We will send you a new version.</p>
          </div>
        )}
      </QuotationDocument>
    </main>
  );
}
