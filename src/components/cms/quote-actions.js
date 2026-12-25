"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import PdfDownloadButton from "@/components/pdf-download-button";
import { quotationMessage, whatsappLink } from "@/lib/crm/whatsapp-link";

/**
 * What to do with a quotation that has gone out.
 *
 * One main button, for what usually comes next: they want a change, so
 * change it and send it again. Their answer is one tap below it, and the
 * rest (the link, the file, the layout) waits under More.
 */

const main = "flex h-12 w-full items-center justify-center rounded-xl bg-accent px-4 text-[15px] font-bold text-white disabled:opacity-50";
const quiet = "flex h-11 w-full items-center justify-center rounded-xl border border-paper-line-strong px-3 text-center text-[13.5px] font-bold text-paper-text disabled:opacity-50";

export default function QuoteActions({
  quotation,
  canWrite,
  customer = {},
  // The other versions, as the page worked them out (lib/crm/quote-versions).
  current = null,
  draft = null,
  nextVersion = quotation.version + 1,
  // The live booking behind an approved quotation, and whether its trip is over.
  booking = null,
  // More rows for the page to add: the layout, and selling the trip again.
  children = null,
}) {
  const [busy, setBusy] = useState(null);
  const [error, setError] = useState(null);
  const [copied, setCopied] = useState(false);
  const router = useRouter();

  const link = typeof window !== "undefined" ? `${window.location.origin}/q/${quotation.token}` : "";
  const message = quotationMessage({
    name: customer.name,
    title: quotation.title,
    total: quotation.total,
    travellers: quotation.travellers,
    version: quotation.version,
    link,
  });
  const replaced = quotation.status === "superseded";
  const newer = current && current.id !== quotation.id && current.version > quotation.version ? current : null;

  // Sharing the PDF file itself needs the phone's share sheet, and the share
  // has to start straight from a tap. Rendering takes a few seconds, so it is
  // two taps: make the file, then share it.
  const [pdfFile, setPdfFile] = useState(null);
  const canShareFiles =
    typeof navigator !== "undefined" &&
    typeof navigator.canShare === "function" &&
    navigator.canShare({ files: [new File([""], "x.pdf", { type: "application/pdf" })] });

  async function preparePdf() {
    setBusy("pdf");
    setError(null);
    try {
      const response = await fetch(`/api/admin/quotations/${quotation.id}/pdf`);
      if (!response.ok) {
        const data = await response.json().catch(() => ({}));
        throw new Error(data.message ?? "The PDF couldn't be made just now.");
      }
      const name = String(quotation.title ?? "")
        .normalize("NFKD")
        .replace(/[^\w\s-]/g, "")
        .trim()
        .replace(/\s+/g, "-")
        .slice(0, 60);
      setPdfFile(new File([await response.blob()], `YaadiGo-Quotation-${name}-v${quotation.version}.pdf`.replace("--", "-"), { type: "application/pdf" }));
    } catch (e) {
      setError(e?.message || "The PDF couldn't be made just now.");
    } finally {
      setBusy(null);
    }
  }

  async function sharePdf() {
    try {
      await navigator.share({ files: [pdfFile], text: message });
    } catch (e) {
      if (e?.name !== "AbortError") setError("This phone couldn't share the file. Use Download PDF instead.");
    }
  }

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      setError(`Couldn't copy it here. The link is ${link}`);
    }
  }

  async function act(action) {
    setBusy(action);
    setError(null);
    try {
      const response = await fetch("/api/admin/quotations", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: quotation.id, action }),
      });
      const data = await response.json();
      // Somebody started the next version already: that is the one to edit.
      const open = action === "revise" ? data.draftId ?? data.quotation?.id : null;
      if (open) {
        router.push(`/admin/quotations/${open}`);
        return;
      }
      if (!response.ok) setError(data.message ?? "That didn't work. Try again.");
      else if (data.warning) setError(data.warning);
      router.refresh();
    } catch {
      setError("Couldn't reach the server.");
    } finally {
      setBusy(null);
    }
  }

  const canChange = canWrite && !draft && quotation.sentAt && !booking?.over;
  const change = (className) => (
    <button type="button" disabled={Boolean(busy)} onClick={() => act("revise")} className={className}>
      {busy === "revise" ? "Opening…" : replaced ? `Start v${nextVersion} from this one` : "Change it and send again"}
    </button>
  );

  return (
    <div className="max-w-2xl rounded-2xl border border-paper-line bg-card p-4">
      {quotation.status === "draft" && <p className="mb-3 text-[14px] text-paper-text">Not sent yet, so the customer cannot see it.</p>}
      {quotation.status === "sent" && <p className="mb-3 text-[14px] text-paper-text">{customer.name || "The customer"} has it. Waiting for their answer.</p>}
      {replaced && <p className="mb-3 text-[14px] text-paper-text">{quotation.sentAt ? "An older version." : "This draft was discarded and never sent."}</p>}
      {quotation.status === "expired" && <p className="mb-3 text-[14px] text-paper-text">This one has expired.</p>}
      {quotation.status === "rejected" && (
        <p className="mb-3 text-[14px] leading-relaxed text-paper-text">
          {quotation.decisionNote ? <>They asked for: <strong>“{quotation.decisionNote}”</strong></> : "They said no to this one."}
        </p>
      )}
      {quotation.status === "approved" && (
        <p className="mb-3 text-[14px] text-paper-text">
          They said yes.
          {booking?.cancelled ? ` Booking ${booking.reference} was cancelled.` : booking && !booking.over ? ` Booking ${booking.reference} follows this version.` : ""}
        </p>
      )}

      <div className="flex flex-col gap-2">
        {newer ? (
          <Link href={`/admin/quotations/${newer.id}`} className={main}>Open v{newer.version}, the one they have</Link>
        ) : canWrite && draft ? (
          <Link href={`/admin/quotations/${draft.id}`} className={main}>Finish v{draft.version}, not sent yet</Link>
        ) : quotation.status === "approved" && booking?.id ? (
          <Link href={`/admin/bookings/${booking.id}`} className={main}>Open the booking</Link>
        ) : (
          canChange && change(main)
        )}

        {quotation.status === "sent" && canWrite && (
          <div className="flex gap-2">
            <button type="button" disabled={Boolean(busy)} onClick={() => act("approve")} className={quiet}>
              {busy === "approve" ? "Saving…" : "They said yes"}
            </button>
            <button type="button" disabled={Boolean(busy)} onClick={() => act("reject")} className={quiet}>
              {busy === "reject" ? "Saving…" : "They said no"}
            </button>
          </div>
        )}
        <Link href={`/admin/quotations/${quotation.id}/preview`} className={quiet}>See what the customer sees</Link>
        {quotation.status === "approved" && booking?.id && canChange && (
          <>
            {change(quiet)}
            {!booking.over && !booking.cancelled && (
              <p className="text-[12.5px] leading-relaxed text-paper-text-muted">
                The booking stays at ₹{Number(booking.total ?? 0).toLocaleString("en-IN")} until they say yes to the new one.
              </p>
            )}
          </>
        )}
      </div>

      {error && <p role="alert" className="mt-3 text-[13px] font-semibold text-danger">{error}</p>}

      <details className="group mt-3 border-t border-paper-line pt-1">
        <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between text-[14px] font-bold text-paper-text">
          More <span aria-hidden="true" className="text-[18px] text-paper-text-faint group-open:rotate-45">+</span>
        </summary>
        <div className="flex flex-col gap-2 pb-1">
          {!replaced && quotation.status !== "draft" && (
            <>
              <a href={whatsappLink(customer.phone, message)} target="_blank" rel="noopener noreferrer" className={quiet}>
                Send the same one again on WhatsApp
              </a>
              <button type="button" onClick={copyLink} className={quiet}>{copied ? "Copied" : "Copy the customer's link"}</button>
            </>
          )}
          <PdfDownloadButton
            href={`/api/admin/quotations/${quotation.id}/pdf`}
            label="Download the PDF"
            filename={`YaadiGo-Quotation-v${quotation.version}.pdf`}
            fullWidth
            className={quiet}
          />
          {canShareFiles && quotation.status !== "draft" && !replaced && (
            <button type="button" disabled={busy === "pdf"} onClick={pdfFile ? sharePdf : preparePdf} className={quiet}>
              {busy === "pdf" ? "Making the PDF…" : pdfFile ? "Ready: share the PDF" : "Share the PDF from this phone"}
            </button>
          )}
          {newer && canChange && change(quiet)}
          {children}
        </div>
      </details>
    </div>
  );
}
