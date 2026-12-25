import { redirect } from "next/navigation";
import Link from "next/link";
import { currentUser } from "@/lib/cms/auth";
import { getLead } from "@/lib/crm/leads";
import { getCustomerDossier } from "@/lib/crm/customers";
import { listQuotations } from "@/lib/crm/quotations";
import { openDraft } from "@/lib/crm/quote-versions";
import { customerCard, findForQuote } from "@/lib/crm/quote-start";
import { tripStartFor } from "@/lib/crm/quote-trip-search";
import { canSeeLead } from "@/lib/crm/scope";
import { userCan } from "@/lib/crm/schema";
import { MANUAL_SOURCES } from "@/lib/marketplace/leads-shared";
import { plainDate } from "@/lib/plain-date";
import QuoteBuilder from "@/components/cms/quote-builder";
import QuoteStart from "@/components/cms/quote-start";

export const metadata = { title: "New quotation" };
export const dynamic = "force-dynamic";

const one = (value) => (Array.isArray(value) ? value[0] : value);

// The three ways someone turns up without the website come first.
const FIRST = ["phone", "whatsapp", "walk-in"];
const SOURCES = [...MANUAL_SOURCES].sort((a, b) => rank(a.value) - rank(b.value));
function rank(value) {
  const i = FIRST.indexOf(value);
  return i === -1 ? FIRST.length : i;
}

/** A returning customer opened from their own page, if this person may see them. */
async function knownCustomer(user, id) {
  if (!id || !userCan(user, "leads.read")) return null;
  const dossier = await getCustomerDossier(id);
  if (!dossier || (!userCan(user, "team.read") && !dossier.ownerIds.includes(user.id))) return null;
  return customerCard({ ...dossier.customer, enquiries: dossier.totals.enquiries, bookings: dossier.totals.bookings });
}

export default async function NewQuotationPage({ searchParams }) {
  const user = await currentUser();
  if (!userCan(user, "quotations.write")) redirect("/admin");

  const params = (await searchParams) ?? {};
  const wanted = params.lead ? await getLead(one(params.lead)) : null;
  // Someone else's lead is treated like no lead: their customer's details do
  // not open because the address was known.
  const lead = canSeeLead(user, wanted) ? wanted : null;
  // Set by the lead page's "Draft quotation" button, so that one tap lands
  // on a drafting quotation rather than an empty form.
  const autoDraft = params.draft === "1";

  if (!lead) {
    const [initial, customer] = await Promise.all([findForQuote(user), knownCustomer(user, one(params.customer))]);
    return (
      <>
        <header className="mb-4">
          <Link href="/admin/quotations" className="font-mono text-[11px] text-paper-text-faint hover:text-paper-text">
            ← Quotations
          </Link>
          <h1 className="mt-1 font-display text-[24px] font-bold tracking-tight text-paper-text">New quotation</h1>
          <p className="mt-1 text-[13.5px] text-paper-text-muted">Who is it for?</p>
        </header>
        <QuoteStart
          sources={SOURCES}
          initial={initial}
          customer={customer}
          canAdd={userCan(user, "leads.write")}
          canSearch={userCan(user, "leads.read")}
        />
      </>
    );
  }

  const [quotations, start] = await Promise.all([listQuotations({ leadId: lead.id }), tripStartFor(lead)]);
  const waiting = openDraft(quotations);

  return (
    <>
      <header className="mb-4">
        <Link
          href="/admin/quotations"
          className="font-mono text-[11px] text-paper-text-faint hover:text-paper-text"
        >
          ← Quotations
        </Link>
        <h1 className="mt-1 font-display text-[24px] font-bold tracking-tight text-paper-text">
          Quote for {lead.name}
        </h1>
        <p className="mt-0.5 font-mono text-[11.5px] text-paper-text-faint">
          {[lead.phone, lead.destination, plainDate(lead.departureDate) ?? lead.dates, lead.groupSize ? `${lead.groupSize} travellers` : null]
            .filter(Boolean)
            .join(" · ")}
        </p>
      </header>

      {waiting && (
        <p className="mb-4 rounded-2xl border border-warn/40 bg-warn/10 px-4 py-3 text-[13px] text-paper-text">
          You already started v{waiting.version} for them.{" "}
          <Link href={`/admin/quotations/${waiting.id}`} className="font-bold text-accent-deep underline">
            Finish that one
          </Link>
        </p>
      )}

      {/* `t` changes each time the assistant is asked, so a second ask starts afresh. */}
      <QuoteBuilder key={params.t ?? "new"} lead={lead} autoDraft={autoDraft} startTrip={start.trip} suggested={start.suggested} />
    </>
  );
}
