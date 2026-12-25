"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  seatedTravellers,
  normaliseBrief,
  briefGaps,
  travellerSummary,
  hotelCategoryLabel,
  mealPlanLabel,
  roomClassLabel,
  occupancyLabel,
  transportLabel,
} from "@/lib/crm/brief";
import { QUOTE_LINE_KINDS, money } from "@/lib/crm/schema";
import { NEW_PAYMENT_SCHEDULE, advanceFromSchedule } from "@/lib/crm/quote-content";
import { PRACTICE_SOURCE } from "@/lib/crm/practice-shared";
import { AlertIcon, CheckIcon, ChevronIcon } from "@/components/icons";
import { takeQuoteAsk } from "@/lib/assistant/quote-ask";
import PdfDownloadButton from "@/components/pdf-download-button";
import HotelLinePicker from "@/components/cms/hotel-line-picker";
import { openWhatsApp } from "@/components/cms/quote-send";
import { beforeTax, lastDay, uncovered, websitePriceLine } from "@/lib/crm/quote-trips";
import QuotePlan from "@/components/cms/quote-plan";
import QuoteTripPicker from "@/components/cms/quote-trip-picker";
import QuotePresentation from "@/components/cms/quote-presentation";
import QuoteToTrip from "@/components/cms/quote-to-trip";

/**
 * The quotation builder.
 *
 * The slow part of quoting was never typing — it is deciding what goes in, at
 * what price, and writing inclusions precise enough that nobody rings back
 * asking whether flights are covered. "Draft with AI" fills all of that from
 * the enquiry; the salesperson then corrects it.
 *
 * Two decisions make that safe rather than reckless:
 *
 *   EVERY TOTAL IS COMPUTED HERE AND AGAIN ON THE SERVER. The client never
 *   posts a total. A figure nobody can reproduce from the lines is the first
 *   thing to go wrong when someone edits a row and forgets the sum.
 *
 *   CONFIDENCE IS VISIBLE. A line the model guessed is marked, and the ones
 *   that need checking are the ones that look like they need checking. An AI
 *   draft that presents invented hotel rates as settled fact is worse than a
 *   blank form.
 */

const field =
  "w-full rounded-lg border border-paper-line-strong bg-paper px-3 py-2 text-[13.5px] outline-none focus:border-accent";
const label = "text-[12px] font-semibold text-paper-text-muted";
const card = "rounded-2xl border border-paper-line bg-card p-4";
const big = "h-12 w-full min-w-0 rounded-xl border border-paper-line-strong bg-paper px-3 text-[16px] font-semibold text-paper-text outline-none focus:border-accent";

const CONFIDENCE = {
  known: { label: "", className: "" },
  estimate: { label: "estimate", className: "bg-warn/20 text-warn" },
  placeholder: { label: "check this", className: "bg-danger/15 text-danger" },
};

const emptyLine = () => ({
  kind: "other",
  label: "",
  detail: "",
  quantity: 1,
  unitPrice: 0,
  perPerson: false,
  unitCost: 0,
  confidence: "known",
});

/** Mirrors priceQuotation() on the server, so the screen and the record agree. */
function price(lines, travellers, discount, taxPercent) {
  const heads = Math.max(1, Number(travellers) || 1);
  const priced = lines.map((line) => {
    const unit = Math.max(0, Number(line.unitPrice) || 0);
    const cost = Math.max(0, Number(line.unitCost) || 0);
    const qty = Math.max(1, Number(line.quantity) || 1);
    const multiplier = line.perPerson ? qty * heads : qty;
    return { ...line, amount: unit * multiplier, costAmount: cost * multiplier };
  });
  const subtotal = priced.reduce((sum, l) => sum + l.amount, 0);
  const cost = priced.reduce((sum, l) => sum + l.costAmount, 0);
  const discountValue = Math.min(Math.max(0, Number(discount) || 0), subtotal);
  const taxable = subtotal - discountValue;
  const tax = Math.round((taxable * (Number(taxPercent) || 0)) / 100);
  const total = taxable + tax;
  // Margin on the pre-tax figure: GST is collected for the government, not
  // earned. Counting it as revenue flatters every deal.
  const hasCost = cost > 0;
  const grossMargin = hasCost ? taxable - cost : null;
  return {
    priced,
    subtotal,
    cost,
    discountValue,
    tax,
    total,
    grossMargin,
    marginPercent: hasCost && taxable > 0 ? Math.round((grossMargin / taxable) * 100) : null,
    perPerson: Math.round(total / heads),
  };
}

/** One thing in the price: what it is and what it sells for. The rest on a tap. */
function LineRow({ line, index, onChange, onRemove }) {
  const meta = CONFIDENCE[line.confidence] ?? CONFIDENCE.known;
  const [open, setOpen] = useState(false);

  return (
    <div className="rounded-xl border border-paper-line bg-paper-dim p-2.5">
      <div className="flex items-center gap-2">
        <input
          value={line.label}
          onChange={(e) => onChange(index, { label: e.target.value })}
          placeholder="What is this?"
          aria-label="What is this?"
          className="min-w-0 flex-1 rounded-lg border border-paper-line-strong bg-paper px-2.5 py-2 text-[13.5px] font-semibold outline-none focus:border-accent"
        />
        <input
          type="number"
          min="0"
          inputMode="numeric"
          aria-label="Price before GST"
          value={line.unitPrice}
          onChange={(e) => onChange(index, { unitPrice: Number(e.target.value) || 0, confidence: "known" })}
          className="w-[92px] shrink-0 rounded-lg border border-paper-line-strong bg-paper px-2 py-2 text-right text-[13.5px] outline-none focus:border-accent"
        />
        <button type="button" onClick={() => onRemove(index)} aria-label="Remove line" className="shrink-0 px-1.5 py-2 text-[17px] font-bold text-paper-text-faint hover:text-danger">
          ×
        </button>
      </div>
      <div className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1">
        {/* The distinction that ruins quotations when it is wrong: a per-head
            price multiplied by the group versus one price for everybody. */}
        <button type="button" onClick={() => onChange(index, { perPerson: !line.perPerson })} className="py-1 text-[12.5px] font-bold text-accent-deep">
          {line.perPerson ? "Per person" : "For the group"} ⇄
        </button>
        <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} className="py-1 text-[12.5px] font-semibold text-paper-text-muted">
          {open ? "Hide" : "Type, quantity, our cost"}
        </button>
        {meta.label && <span className={`rounded px-1.5 py-0.5 text-[11px] font-bold ${meta.className}`}>{meta.label}</span>}
      </div>
      {open && (
        <div className="mt-2 grid grid-cols-3 gap-2">
          <label className="flex min-w-0 flex-col gap-1">
            <span className={label}>Type</span>
            <select value={line.kind} onChange={(e) => onChange(index, { kind: e.target.value })} className={field}>
              {QUOTE_LINE_KINDS.map((k) => (
                <option key={k.value} value={k.value}>
                  {k.label}
                </option>
              ))}
            </select>
          </label>
          <label className="flex min-w-0 flex-col gap-1">
            <span className={label}>Quantity</span>
            <input type="number" min="1" inputMode="numeric" value={line.quantity} onChange={(e) => onChange(index, { quantity: Number(e.target.value) || 1 })} className={field} />
          </label>
          <label className="flex min-w-0 flex-col gap-1">
            {/* What we pay the supplier. Without it a discount is guesswork. */}
            <span className={label}>Our cost ₹</span>
            <input type="number" min="0" inputMode="numeric" value={line.unitCost ?? 0} onChange={(e) => onChange(index, { unitCost: Number(e.target.value) || 0 })} className={field} />
          </label>
        </div>
      )}
    </div>
  );
}

function Chips({ items, onChange, placeholder }) {
  const [value, setValue] = useState("");

  return (
    <div>
      <div className="flex flex-wrap gap-1.5">
        {items.map((item, i) => (
          <span
            key={`${item}-${i}`}
            className="flex items-center gap-1.5 rounded-lg bg-paper-dim px-2.5 py-1.5 text-[12.5px] text-paper-text"
          >
            {item}
            <button
              type="button"
              onClick={() => onChange(items.filter((_, index) => index !== i))}
              className="font-bold text-paper-text-faint hover:text-danger"
              aria-label="Remove"
            >
              ×
            </button>
          </span>
        ))}
      </div>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (!value.trim()) return;
          onChange([...items, value.trim()]);
          setValue("");
        }}
        className="mt-2"
      >
        <input
          value={value}
          onChange={(e) => setValue(e.target.value)}
          placeholder={placeholder}
          className={field}
        />
      </form>
    </div>
  );
}


/**
 * What the salesperson already confirmed, restated above the pricing.
 *
 * Read-only on purpose: the brief is edited on the lead, and two places to
 * change one fact is how they end up disagreeing. This is a reminder, not a
 * second form — but it links back, because the commonest reason to want it is
 * that something was missed.
 *
 * Shows gaps as loudly as facts. Pricing a trip without knowing the meal plan
 * is the specific mistake this whole feature exists to prevent, and finding
 * out after the quotation has gone is too late.
 */
function BriefRecap({ lead }) {
  const brief = normaliseBrief(lead.brief);
  const gaps = briefGaps(lead);
  const pax = travellerSummary(lead);

  const facts = [
    lead.departureDate
      ? `${lead.departureDate}${lead.departureFlexible ? " (flexible)" : ""}`
      : null,
    pax || null,
    brief.hotelCategory ? hotelCategoryLabel(brief.hotelCategory) : null,
    brief.mealPlan ? mealPlanLabel(brief.mealPlan) : null,
    // Only rooms someone chose: the normalised brief fills in one double.
    lead.brief?.rooms?.length
      ? brief.rooms
          .map(
            (r) =>
              `${r.count} × ${roomClassLabel(r.roomClass)} ${occupancyLabel(r.occupancy)}` +
              (r.extraMattress ? ` +${r.extraMattress} mattress` : "")
          )
          .join(", ")
      : null,
    brief.transportModes?.length ? brief.transportModes.map(transportLabel).join(" + ") : null,
    lead.budgetAmount
      ? `Budget ₹${Number(lead.budgetAmount).toLocaleString("en-IN")} ${
          lead.budgetPerPerson === false ? "total" : "pp"
        }`
      : null,
  ].filter(Boolean);

  if (facts.length === 0 && gaps.length === 0) return <p className="text-[13px] text-paper-text-muted">Nothing noted yet.</p>;

  return (
    <div>
      <Link href={`/admin/leads/${lead.id}`} className="text-[13px] font-bold text-accent-deep">
        Change this on their enquiry
      </Link>

      {facts.length > 0 && (
        <div className="mt-2 flex flex-wrap gap-1.5">
          {facts.map((fact) => (
            <span
              key={fact}
              className="rounded-full bg-ink/6 px-2.5 py-1 text-[12.5px] text-paper-text"
            >
              {fact}
            </span>
          ))}
        </div>
      )}

      {brief.specialRequests?.trim() ? (
        <p className="mt-2 text-[12.5px] text-paper-text-muted">
          Special requests — {brief.specialRequests.trim()}
        </p>
      ) : null}

      {gaps.length > 0 && (
        <p className="mt-2.5 flex items-start gap-1.5 text-[12.5px] text-paper-text-muted">
          <AlertIcon size={13} className="mt-0.5 shrink-0" />
          <span>
            Not confirmed yet: <span className="text-paper-text">{gaps.join(", ")}</span>. The price
            below assumes them.
          </span>
        </p>
      )}
    </div>
  );
}

const same = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
// A tap on a filled number is there to replace it, not to type after it.
const selectAll = (e) => e.target.select();
const isBlank = (line) => !line.label && !line.unitPrice && !line.unitCost;

/**
 * Put a published trip into the builder. The days and photos are the trip's.
 * Everything else is filled only where it is empty or still what an earlier
 * trip put there, so a title, a price or a list somebody typed stays.
 */
function withTrip(state, trip, last, lead) {
  const { form } = state;
  const line = websitePriceLine(trip, form.taxPercent, form.travellers);
  const priceFree = form.lines.every(isBlank) || (last?.line && form.lines.length === 1 && form.lines[0].confidence === "estimate" && form.lines[0].label === last.line.label);
  const starter = `${lead.destination ?? "Custom trip"} — proposal`;
  const next = {
    form: {
      ...form,
      title: !form.title || form.title === starter || form.title === last?.title ? trip.title : form.title,
      summary: !form.summary || form.summary === last?.summary ? trip.summary : form.summary,
      destination: form.destination || trip.destination || "",
      durationDays: !form.durationDays || form.durationDays === last?.durationDays ? trip.durationDays : form.durationDays,
      inclusions: !form.inclusions.length || same(form.inclusions, last?.inclusions) ? trip.inclusions : form.inclusions,
      exclusions: !form.exclusions.length || same(form.exclusions, last?.exclusions) ? trip.exclusions : form.exclusions,
      lines: line && priceFree ? [line] : form.lines,
    },
    plan: { title: trip.title, from: { kind: trip.kind, slug: trip.slug, title: trip.title }, days: trip.days },
    cover: trip.cover,
    photos: trip.photos,
  };
  return { ...next, applied: { ...trip, line: line && priceFree ? line : null, priced: Boolean(line && priceFree) } };
}

/** The day plan as it is stored: a row nobody wrote anything in is left out. */
function planToSave(plan) {
  const days = (plan?.days ?? [])
    .filter((d) => [d.title, d.summary, d.morning, d.afternoon, d.evening].some((t) => String(t ?? "").trim()) || d.imageId || d.imageUrl)
    .map((d) => ({ ...d, title: String(d.title ?? "").trim() || `Day ${d.day}` }));
  return {
    ...(plan?.title ? { title: String(plan.title).slice(0, 160) } : {}),
    ...(plan?.from ? { from: plan.from } : {}),
    days,
  };
}

function firstState({ lead, existing, startTrip }) {
  const saved = existing?.content ?? {};
  const state = {
    form: firstForm(lead, existing),
    plan: existing ? existing.itinerary ?? null : lead.itinerary ?? null,
    cover: saved.heroImageId || saved.heroImageUrl ? { id: saved.heroImageId ?? null, url: saved.heroImageUrl ?? null, alt: "" } : null,
    photos: saved.tripPhotos ?? [],
    applied: null,
  };
  return !existing && startTrip ? withTrip(state, startTrip, null, lead) : state;
}

const firstForm = (lead, existing) => ({
    title: existing?.title ?? `${lead.destination ?? "Custom trip"} — proposal`,
    summary: existing?.summary ?? "",
    destination: existing?.destination ?? lead.destination ?? "",
    durationDays: existing?.durationDays ?? null,
    // Goes with the approved quotation to the booking and to operations.
    startDate: existing?.startDate?.slice(0, 10) ?? lead.departureDate ?? "",
    // The brief's head count beats `groupSize`: it is what the salesperson
    // confirmed on the call, and it knows the difference between an adult
    // and a four-year-old. Infants are excluded — they are not a priced head.
    // `||`, not `??`: an empty brief counts 0 seated travellers, and 0 is not
    // null — so a lead that said "2 travellers" opened at 0, every per-person
    // line priced at nothing, and the draft showed ₹42,473 instead of ₹64,155
    // (review 2026-10-14-full-function-test, F4).
    travellers: existing?.travellers || seatedTravellers(lead) || lead.groupSize || 2,
    discount: existing?.discount ?? 0,
    taxPercent: existing?.taxPercent ?? 5,
    lines: existing?.lines ?? [emptyLine()],
    inclusions: existing?.inclusions ?? [],
    exclusions: existing?.exclusions ?? [],
    terms: existing?.terms ?? "",
});

export default function QuoteBuilder({ lead, existing, autoDraft = false, startTrip = null, suggested = [], had = null, layout = null, resell = null, terms = null }) {
  const [start] = useState(() => firstState({ lead, existing, startTrip }));
  const [form, setForm] = useState(start.form);
  // The day plan and the photos the customer will see.
  const [plan, setPlan] = useState(start.plan);
  const [cover, setCover] = useState(start.cover);
  const [photos, setPhotos] = useState(start.photos);
  const [applied, setApplied] = useState(start.applied);
  const [undo, setUndo] = useState(null);
  const days = plan?.days ?? [];

  // What they pay first. Undefined until somebody types, so an agreed amount
  // or an older customer's terms are never changed by opening this screen.
  const [advance, setAdvance] = useState(undefined);
  // Everybody has an email before a quotation goes out (lib/crm/quotations.js).
  const emailMissing = !lead.email && lead.source !== PRACTICE_SOURCE;
  const [email, setEmail] = useState("");
  const emailRef = useRef(null);

  const [quotationId, setQuotationId] = useState(existing?.id ?? null);
  const [status, setStatus] = useState(existing?.status ?? null);
  const [assumptions, setAssumptions] = useState([]);
  const [grounding, setGrounding] = useState(null);
  const [question, setQuestion] = useState(null);
  const [drafting, setDrafting] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [saved, setSaved] = useState(null);
  const [pickingHotel, setPickingHotel] = useState(false);
  const router = useRouter();

  const totals = useMemo(
    () => price(form.lines, form.travellers, form.discount, form.taxPercent),
    [form.lines, form.travellers, form.discount, form.taxPercent]
  );

  const firstPart = Math.max(0, advance ?? advanceFromSchedule(totals.total, terms?.schedule ?? NEW_PAYMENT_SCHEDULE, form.travellers));

  const set = (patch) => setForm((prev) => ({ ...prev, ...patch }));

  function changeLine(index, patch) {
    setForm((prev) => ({
      ...prev,
      lines: prev.lines.map((line, i) => (i === index ? { ...line, ...patch } : line)),
    }));
  }

  function takeTrip(trip) {
    setUndo({ form, plan, cover, photos, applied });
    const next = withTrip({ form }, trip, applied, lead);
    setForm(next.form);
    setPlan(next.plan);
    setCover(next.cover);
    setPhotos(next.photos);
    setApplied(next.applied);
  }

  function undoTrip() {
    setForm(undo.form);
    setPlan(undo.plan);
    setCover(undo.cover);
    setPhotos(undo.photos);
    setApplied(undo.applied);
    setUndo(null);
  }

  // Days follows the plan while the two agree, so dropping a day is one tap.
  function changeDays(next) {
    const before = lastDay(days);
    setPlan({ ...(plan ?? {}), days: next });
    if (!form.durationDays || form.durationDays === before) set({ durationDays: lastDay(next) || null });
    setUndo(null);
  }

  const [asked, setAsked] = useState(null);

  async function draftWithAI(ask = asked) {
    setAsked(ask);
    const elsewhere = ask?.destination && ask.destination.toLowerCase() !== String(lead.destination ?? "").toLowerCase();
    const kept = days.length && !elsewhere ? planToSave(plan) : null;
    setDrafting(true);
    setError(null);
    try {
      const response = await fetch("/api/admin/quotations/draft", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        // It prices the plan on the screen. It never rewrites one.
        body: JSON.stringify({ leadId: lead.id, ...(ask ?? {}), ...(kept ? { itinerary: { ...kept, durationDays: form.durationDays } } : {}) }),
      });
      const data = await response.json();
      if (!response.ok) {
        setError(data.message);
        return;
      }
      const d = data.draft;
      set({
        title: d.title,
        summary: d.summary,
        durationDays: kept ? form.durationDays ?? d.durationDays : d.durationDays,
        lines: d.lines.map((l) => ({ ...l, detail: l.detail ?? "" })),
        inclusions: d.inclusions,
        exclusions: d.exclusions,
        ...(ask?.destination ? { destination: ask.destination } : {}),
        ...(ask?.travellers ? { travellers: ask.travellers } : {}),
      });
      if (!kept && d.itinerary?.days?.length) {
        setPlan(d.itinerary);
        // The AI wrote these for another place than the trip that was here.
        if (elsewhere) {
          setCover(null);
          setPhotos([]);
        }
        setApplied(null);
      }
      setUndo(null);
      setAssumptions(d.assumptions ?? []);
      setGrounding(data.grounding ?? null);
      setQuestion(d.clarifyingQuestion ?? null);
    } catch {
      setError("Couldn't reach the server.");
    } finally {
      setDrafting(false);
    }
  }

  /**
   * Arriving from "Draft quotation" on the lead goes straight into the draft.
   *
   * The two-minute target cannot survive a landing page: the salesperson has
   * already decided they want a quotation, and making them find a second
   * button is a step that buys nothing. Guarded by a ref rather than the
   * `drafting` flag because React runs effects twice in development and the
   * draft costs a model call.
   */
  const autoDrafted = useRef(false);
  useEffect(() => {
    if (!autoDraft || existing || autoDrafted.current) return;
    autoDrafted.current = true;
    draftWithAI(takeQuoteAsk(lead.id));
    // draftWithAI is stable for the life of this component and re-running on
    // its identity would fire a second paid call.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoDraft, existing]);

  // Changes under "How it looks" go with every save, whichever button makes it.
  const [layoutEdits, setLayoutEdits] = useState(null);
  const [layoutSaved, setLayoutSaved] = useState(true);

  async function save(action = "save", id = quotationId) {
    setBusy(true);
    setError(null);
    setSaved(null);

    const draft = {
      ...form,
      // A price is enough to save: what it is for has a name already.
      lines: form.lines
        .filter((line, i) => i === 0 || !isBlank(line))
        .map((line) => (line.label?.trim() ? line : { ...line, label: plan?.title || (form.destination ? `${form.destination} trip` : "Your trip") })),
      durationDays: form.durationDays ?? null,
      travellers: Number(form.travellers) || 1,
      discount: Number(form.discount) || 0,
      taxPercent: Number(form.taxPercent) || 0,
      terms: form.terms || null,
      startDate: form.startDate || null,
      ...(advance === undefined ? {} : { advance }),
      itinerary: planToSave(plan),
      content: {
        heroImageId: cover?.id ?? null,
        heroImageUrl: cover?.id ? null : cover?.url ?? null,
        tripPhotos: photos.map(({ id, url, alt }) => ({ id: id ?? null, url: id ? null : url ?? null, alt: alt ?? null })),
        dayPhotos: days.some((d) => d.imageId || d.imageUrl),
        // What is on this screen is the plan, even when it is empty.
        planKept: true,
      },
    };

    try {
      if (id && !layoutSaved) {
        const looks = await fetch("/api/admin/quotations", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ id, action: "presentation", content: layoutEdits }),
        });
        if (!looks.ok) {
          setError((await looks.json()).message);
          return null;
        }
        setLayoutSaved(true);
      }
      const response = id
        ? await fetch("/api/admin/quotations", {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ id, action, draft, ...(action === "send" && emailMissing ? { email: email.trim() } : {}) }),
          })
        : await fetch("/api/admin/quotations", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ leadId: lead.id, draft }),
          });

      const data = await response.json();
      if (!response.ok) {
        setError(data.message);
        return null;
      }

      // The address bar follows the record. It stayed on /quotations/new after
      // the first save, so a reload or a shared link opened a blank builder
      // (F14). replaceState, not router.replace: remounting would throw away
      // the AI's assumptions and question, which are not stored.
      if (!id && typeof window !== "undefined") {
        window.history.replaceState(null, "", `/admin/quotations/${data.quotation.id}`);
      }
      setQuotationId(data.quotation.id);
      setStatus(data.quotation.status);
      setSaved(
        action === "send"
          ? lead.phone ? "Sent. WhatsApp is opening with the message ready." : "Sent by email."
          : `Saved as version ${data.quotation.version}.`
      );
      // The buttons and total above the form are the server's; keep them in step.
      if (existing) router.refresh();
      return data.quotation;
    } catch {
      setError("Couldn't reach the server.");
      return null;
    } finally {
      setBusy(false);
    }
  }

  function canGo() {
    setSaved(null);
    if (!(totals.total > 0)) return void setError("Put in a price first.");
    if (firstPart > totals.total) return void setError("The advance is more than the price.");
    if (emailMissing && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email.trim())) {
      emailRef.current?.focus();
      return void setError(`Add ${lead.name}'s email first. Receipts and tickets go there.`);
    }
    return true;
  }

  // One tap: save what is on screen, mark it sent, open their WhatsApp with
  // the message and link ready.
  async function send() {
    if (!canGo()) return;
    const draft = quotationId ? { id: quotationId } : await save("save");
    if (!draft) return;
    const done = await save("send", draft.id);
    if (!done) return;
    if (lead.phone) openWhatsApp(lead, done);
    // The address is already this quotation's; read it again as a sent one.
    else window.location.reload();
  }

  /**
   * What the customer gets, in this same tab.
   *
   * It was a link to the page it stood on, so it did nothing at all, and the
   * other button for it opened a blank tab first, which the installed app and
   * pop-up blockers swallow. Now it saves, goes there, and says why when it
   * cannot.
   */
  const [opening, setOpening] = useState(false);
  async function seeIt() {
    setOpening(true);
    const done = await save("save");
    if (!done) {
      setOpening(false);
      return;
    }
    const to = `/admin/quotations/${done.id}/preview`;
    // A new quotation has no page of its own to come back to yet.
    if (existing) router.push(to);
    else router.replace(to);
  }

  /** The draft without a message from here: it goes by email, or by hand. */
  async function markSent() {
    if (!canGo()) return;
    const draft = await save("save");
    if (draft && (await save("send", draft.id))) window.location.reload();
  }

  async function discard() {
    if (!window.confirm("Discard this draft? It has not been sent, and this cannot be undone.")) return;
    setBusy(true);
    setError(null);
    try {
      const response = await fetch("/api/admin/quotations", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: quotationId, action: "discard" }),
      });
      if (response.ok) {
        router.push("/admin/quotations");
        router.refresh();
        return;
      }
      setError((await response.json().catch(() => ({}))).message ?? "That didn't work. Try again.");
    } catch {
      setError("Couldn't reach the server.");
    }
    setBusy(false);
  }

  // Everything that is not needed for a first quotation, one row each.
  const [moreOpen, setMoreOpen] = useState(false);
  const [section, setSection] = useState(null);
  function openMore(key) {
    setMoreOpen(true);
    setSection(key);
    setTimeout(() => document.getElementById(`more-${key}`)?.scrollIntoView({ behavior: "smooth", block: "start" }), 60);
  }

  // One price for the trip is one field: what a person pays, GST and all.
  const onePrice = form.lines.length === 1 && Number(form.lines[0].quantity || 1) === 1 && !Number(form.discount);
  const [typedPrice, setTypedPrice] = useState(null);
  function setPersonPrice(text) {
    setTypedPrice(text);
    const line = form.lines[0];
    set({
      lines: [
        {
          ...line,
          label: line.label || plan?.title || (form.destination ? `${form.destination} trip` : "Your trip"),
          unitPrice: beforeTax(text, form.taxPercent, form.travellers),
          perPerson: true,
          confidence: "known",
        },
      ],
    });
  }

  /** More people, same price each: the line is worked out again, so the total stays right. */
  function setPeople(travellers) {
    const line = form.lines[0];
    const each = onePrice && line.perPerson && travellers ? totals.perPerson : 0;
    set({ travellers, ...(each ? { lines: [{ ...line, unitPrice: beforeTax(each, form.taxPercent, travellers) }] } : {}) });
  }

  const planned = lastDay(days);
  const unwritten = planned ? uncovered(days.filter((d) => String(d.title || d.summary || d.morning || "").trim()), form.durationDays) : [];

  const sent = status && status !== "draft";

  const rows = [
    {
      key: "plan",
      name: "Day plan and photos",
      hint: planned ? `${planned} ${planned === 1 ? "day" : "days"}` : "No days yet",
      body: (
        <QuotePlan
          days={days}
          onDays={changeDays}
          durationDays={form.durationDays}
          cover={cover}
          onCover={setCover}
          photos={photos}
          onPhotos={setPhotos}
          near={form.destination || lead.destination || ""}
        />
      ),
    },
    {
      key: "price",
      name: "Price details",
      hint: `${form.lines.length} ${form.lines.length === 1 ? "item" : "items"}, GST ${form.taxPercent}%${Number(form.discount) ? ", discount" : ""}`,
      body: (
        <>
          <p className={label}>Prices here are before GST.</p>
          <div className="mt-2 flex flex-col gap-2">
            {form.lines.map((line, index) => (
              <LineRow key={index} line={line} index={index} onChange={changeLine} onRemove={(i) => set({ lines: form.lines.filter((_, x) => x !== i) })} />
            ))}
          </div>
          <div className="mt-2.5 flex flex-wrap gap-x-5 gap-y-1.5">
            <button type="button" onClick={() => set({ lines: [...form.lines, emptyLine()] })} className="py-1 text-[13px] font-bold text-accent-deep">
              + Add an item
            </button>
            <button type="button" onClick={() => setPickingHotel((v) => !v)} aria-expanded={pickingHotel} className="py-1 text-[13px] font-bold text-accent-deep">
              + Add a hotel from our list
            </button>
          </div>
          {pickingHotel && (
            <div className="mt-2">
              <HotelLinePicker
                destination={form.destination}
                defaultCheckIn={lead.departureDate ?? ""}
                onClose={() => setPickingHotel(false)}
                onAdd={(line) => {
                  // Replace the untouched starter line rather than leave a blank under it.
                  setForm((prev) => ({ ...prev, lines: [...prev.lines.filter((l) => !isBlank(l)), line] }));
                  setPickingHotel(false);
                }}
              />
            </div>
          )}
          <div className="mt-3 grid grid-cols-2 gap-2">
            <label className="flex flex-col gap-1">
              <span className={label}>Discount ₹</span>
              <input type="number" min="0" inputMode="numeric" value={form.discount} onChange={(e) => set({ discount: Number(e.target.value) || 0 })} className={field} />
            </label>
            <label className="flex flex-col gap-1">
              <span className={label}>GST %</span>
              <input type="number" min="0" max="40" inputMode="numeric" value={form.taxPercent} onChange={(e) => set({ taxPercent: Number(e.target.value) || 0 })} className={field} />
            </label>
          </div>
          <dl className="mt-3 flex flex-col gap-1.5 border-t border-paper-line pt-3 text-[13px]">
            <div className="flex justify-between">
              <dt className="text-paper-text-muted">Before GST</dt>
              <dd className="font-semibold text-paper-text">{money(totals.subtotal)}</dd>
            </div>
            {totals.discountValue > 0 && (
              <div className="flex justify-between">
                <dt className="text-paper-text-muted">Discount</dt>
                <dd className="font-semibold text-good">− {money(totals.discountValue)}</dd>
              </div>
            )}
            <div className="flex justify-between">
              <dt className="text-paper-text-muted">GST {form.taxPercent}%</dt>
              <dd className="font-semibold text-paper-text">{money(totals.tax)}</dd>
            </div>
            <div className="flex justify-between font-bold">
              <dt>Total</dt>
              <dd>{money(totals.total)}</dd>
            </div>
            {totals.cost > 0 && (
              <div className="flex justify-between">
                <dt className="text-paper-text-muted">We keep, after {money(totals.cost)} cost</dt>
                {/* 12% is roughly where an Indian package stops being worth
                    running once the desk's own time is counted. */}
                <dd className={`font-semibold ${totals.marginPercent >= 15 ? "text-good" : totals.marginPercent >= 8 ? "text-warn" : "text-danger"}`}>
                  {money(totals.grossMargin)} · {totals.marginPercent}%
                </dd>
              </div>
            )}
          </dl>
        </>
      ),
    },
    {
      key: "words",
      name: "Title and what is included",
      hint: `${form.inclusions.length} included`,
      body: (
        <div className="flex flex-col gap-3">
          <label className="flex flex-col gap-1">
            <span className={label}>Title</span>
            <input value={form.title} onChange={(e) => set({ title: e.target.value })} className={field} />
          </label>
          <label className="flex flex-col gap-1">
            <span className={label}>First lines the customer reads</span>
            <textarea value={form.summary} onChange={(e) => set({ summary: e.target.value })} rows={3} className={`${field} resize-y`} />
          </label>
          <div>
            <p className={`${label} mb-1.5`}>Included</p>
            <Chips items={form.inclusions} onChange={(v) => set({ inclusions: v })} placeholder="Type one and press enter" />
          </div>
          <div>
            <p className={`${label} mb-1.5`}>Not included</p>
            <Chips items={form.exclusions} onChange={(v) => set({ exclusions: v })} placeholder="Type one and press enter" />
          </div>
        </div>
      ),
    },
    {
      key: "ai",
      name: "Draft it with AI",
      hint: days.length ? "Prices this plan" : "Writes the plan and price",
      body: (
        <>
          <p className="text-[13px] leading-relaxed text-paper-text-muted">
            {days.length ? "Fills the price and what is included from what they told us. Your day plan stays as it is." : "Writes the day plan, price and what is included from what they told us."}
          </p>
          <button type="button" onClick={() => draftWithAI()} disabled={drafting} className="mt-2.5 h-11 rounded-xl border border-accent px-4 text-[13.5px] font-bold text-accent-deep disabled:opacity-50">
            {drafting ? "Drafting…" : "Draft with AI"}
          </button>
        </>
      ),
    },
    {
      key: "asked",
      name: `What ${lead.name} asked for`,
      hint: "",
      body: <BriefRecap lead={lead} />,
    },
    layout && {
      key: "layout",
      name: "Layout, hotels and flights",
      hint: "",
      body: <QuotePresentation quotation={layout.quotation} initialContent={layout.content} coverElsewhere edits={layoutEdits} onEdit={(patch) => { setLayoutEdits((prev) => ({ ...prev, ...patch })); setLayoutSaved(false); }} />,
    },
    {
      key: "file",
      name: quotationId ? "PDF, email or discard" : "PDF or email",
      hint: "",
      body: (
        <div className="flex flex-col gap-2">
          {/* Saves what is on screen first, so the file is never an older price. */}
          <PdfDownloadButton
            before={async () => {
              const quotation = await save("save");
              if (!quotation) throw new Error("Not saved, so no PDF was made. The reason is above the Send button.");
              return `/api/admin/quotations/${quotation.id}/pdf`;
            }}
            label="Download the PDF"
            disabled={busy}
            fullWidth
            className="h-11 w-full rounded-xl border border-paper-line-strong px-4 text-[13.5px] font-bold text-paper-text"
          />
          {lead.phone && (
            <button type="button" onClick={markSent} disabled={busy} className="h-11 w-full rounded-xl border border-paper-line-strong px-4 text-[13.5px] font-bold text-paper-text disabled:opacity-50">
              {lead.email ? `Send by email only, to ${lead.email}` : "Mark as sent, without WhatsApp"}
            </button>
          )}
          {quotationId && (
            <button type="button" onClick={discard} disabled={busy} className="h-11 w-full rounded-xl px-4 text-[13.5px] font-bold text-danger disabled:opacity-50">
              Discard this draft
            </button>
          )}
        </div>
      ),
    },
    resell && quotationId && {
      key: "resell",
      name: "Sell this trip again",
      hint: "",
      body: <QuoteToTrip quotationId={quotationId} canPublish={resell.canPublish} />,
    },
  ].filter(Boolean);

  return (
    <div className="flex max-w-2xl flex-col gap-3 pb-8">
      {had && !sent && (
        <p className="text-[13.5px] text-paper-text-muted">
          {lead.name} still has v{had.version}. Sending this one replaces it.
        </p>
      )}

      {(drafting || question || assumptions.length > 0) && (
        <div className="rounded-2xl border border-accent/30 bg-accent/5 p-4 text-[13px] leading-relaxed text-paper-text" role="status">
          {drafting ? (
            <p className="font-semibold">AI is writing the quotation…</p>
          ) : (
            <>
              <p className="font-semibold">AI draft ready. Check the price before you send it.</p>
              {asked?.instruction && <p className="mt-1">You asked for: {asked.instruction}</p>}
              {question && <p className="mt-1">Ask {lead.name}: {question}</p>}
              <details className="mt-1.5">
                <summary className="cursor-pointer font-bold text-accent-deep">What it assumed</summary>
                <ul className="mt-1 list-disc pl-5 text-paper-text-muted">
                  {grounding && (
                    <li>
                      {grounding.anchored ? `Priced against ${grounding.comparedWith.join(", ")}` : "No trip like this on the website, so check every price"}
                      {grounding.season ? `. ${grounding.season}` : ""}
                    </li>
                  )}
                  {assumptions.map((a) => (
                    <li key={a}>{a}</li>
                  ))}
                </ul>
              </details>
            </>
          )}
        </div>
      )}

      {sent ? (
        <p className={`${card} text-[14px] font-semibold text-paper-text`}>
          Sent.{" "}
          <button type="button" onClick={() => window.location.reload()} className="text-accent-deep underline">
            Open it
          </button>
        </p>
      ) : (
        <>
          <QuoteTripPicker
            place={form.destination || lead.destination}
            days={form.durationDays}
            suggested={suggested}
            applied={applied}
            current={days.length ? { title: plan?.from?.title ?? form.title, days: planned, photo: cover } : null}
            onPick={takeTrip}
            onUndo={undo ? undoTrip : null}
            onPlan={() => openMore("plan")}
          />

          <section className={`${card} grid grid-cols-6 gap-3`} aria-label="Dates and price">
            <label className="col-span-6 flex min-w-0 flex-col gap-1 sm:col-span-2">
              <span className={label}>Travel date</span>
              <input type="date" value={form.startDate} onChange={(e) => set({ startDate: e.target.value })} className={big} />
            </label>
            <label className="col-span-3 flex min-w-0 flex-col gap-1 sm:col-span-2">
              <span className={label}>People</span>
              <input type="number" min="1" inputMode="numeric" value={form.travellers} onFocus={selectAll} onChange={(e) => setPeople(Number(e.target.value) || "")} onBlur={() => form.travellers || set({ travellers: 1 })} className={big} />
            </label>
            <label className="col-span-3 flex min-w-0 flex-col gap-1 sm:col-span-2">
              {/* Days, not nights: the customer's page prints it as days. */}
              <span className={label}>Days</span>
              <input type="number" min="1" inputMode="numeric" value={form.durationDays ?? ""} onFocus={selectAll} onChange={(e) => set({ durationDays: Number(e.target.value) || null })} className={big} />
            </label>
            {unwritten.length > 0 && (
              <p className="col-span-6 -mt-1 text-[12.5px] text-paper-text">
                Day {unwritten.join(", ")} {unwritten.length === 1 ? "is" : "are"} not written.{" "}
                <button type="button" onClick={() => openMore("plan")} className="font-bold text-accent-deep underline">
                  Write {unwritten.length === 1 ? "it" : "them"}
                </button>
              </p>
            )}
            {onePrice ? (
              <label className="col-span-6 flex min-w-0 flex-col gap-1">
                <span className={label}>Price per person{Number(form.taxPercent) ? ", GST included" : ""} (₹)</span>
                <input
                  type="number"
                  min="0"
                  inputMode="numeric"
                  value={typedPrice ?? (totals.perPerson || "")}
                  onFocus={selectAll}
                  onChange={(e) => setPersonPrice(e.target.value)}
                  onBlur={() => setTypedPrice(null)}
                  placeholder="0"
                  className={big}
                />
                {applied?.priced && form.lines[0].confidence === "estimate" && <span className="text-[12.5px] text-paper-text-muted">The website&apos;s price. Change it if you agreed another.</span>}
              </label>
            ) : (
              <div className="col-span-6">
                <p className={label}>Price</p>
                <ul className="mt-1 text-[14px] text-paper-text">
                  {totals.priced.map((l, i) => (
                    <li key={i} className="flex justify-between gap-3 py-0.5">
                      <span className="min-w-0 truncate">{l.label || "Not named yet"}</span>
                      <span className="shrink-0 font-semibold">{money(l.amount)}</span>
                    </li>
                  ))}
                </ul>
                <button type="button" onClick={() => openMore("price")} className="mt-1 text-[13px] font-bold text-accent-deep">
                  Change the prices
                </button>
              </div>
            )}
            {totals.total > 0 && (
              <label className="col-span-6 flex min-w-0 flex-col gap-1">
                <span className={label}>Advance to confirm (₹)</span>
                <input
                  type="number"
                  min="1"
                  inputMode="numeric"
                  value={advance === null ? "" : firstPart || ""}
                  onFocus={selectAll}
                  onChange={(e) => setAdvance(e.target.value === "" ? null : Math.round(Number(e.target.value)) || null)}
                  placeholder={String(Math.round(totals.total / 2))}
                  className={big}
                />
                <span className="text-[12.5px] text-paper-text-muted">
                  {advance === null || firstPart === Math.round(totals.total / 2) ? "Half of the price." : `${Math.round((firstPart / totals.total) * 100)}% of the price.`} They pay it on the quotation&apos;s link.
                </span>
              </label>
            )}
            {emailMissing && (
              <label className="col-span-6 flex min-w-0 flex-col gap-1">
                <span className={label}>{lead.name}&apos;s email, for receipts and tickets</span>
                <input ref={emailRef} type="email" autoComplete="off" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="name@example.com" className={big} />
              </label>
            )}
          </section>

          <section className="rounded-2xl border border-paper-line bg-card">
            <button type="button" onClick={() => setMoreOpen((o) => !o)} aria-expanded={moreOpen} className="flex min-h-12 w-full items-center justify-between px-4 text-left text-[14px] font-bold text-paper-text">
              More
              <span className={`text-paper-text-faint transition-transform ${moreOpen ? "rotate-90" : ""}`}><ChevronIcon size={14} /></span>
            </button>
            {moreOpen && (
              <ul className="border-t border-paper-line">
                {rows.map((row) => (
                  <li key={row.key} id={`more-${row.key}`} className="scroll-mt-20 border-b border-paper-line last:border-b-0">
                    <button
                      type="button"
                      onClick={() => setSection(section === row.key ? null : row.key)}
                      aria-expanded={section === row.key}
                      className="flex min-h-12 w-full items-center justify-between gap-3 px-4 text-left"
                    >
                      <span className="text-[14px] font-semibold text-paper-text">{row.name}</span>
                      <span className="flex shrink-0 items-center gap-2 text-[12.5px] text-paper-text-muted">
                        {row.hint}
                        <span className={`transition-transform ${section === row.key ? "rotate-90" : ""}`}><ChevronIcon size={12} /></span>
                      </span>
                    </button>
                    {section === row.key && <div className="px-4 pb-4">{row.body}</div>}
                  </li>
                ))}
              </ul>
            )}
          </section>

          <button type="button" onClick={() => save("save")} disabled={busy} className="self-start px-1 py-1.5 text-[13.5px] font-bold text-accent-deep disabled:opacity-50">
            Save and finish later
          </button>

          {/* The bar that stays: what it comes to, a look at it, and Send. */}
          <div className="sticky bottom-[76px] z-10 rounded-2xl border border-paper-line-strong bg-card/95 p-3 shadow-lg shadow-ink/10 backdrop-blur lg:bottom-4">
            {error && (
              <p role="alert" className="mb-2 flex items-start gap-1.5 text-[13px] font-semibold text-danger">
                <AlertIcon size={13} className="mt-0.5 shrink-0" /> {error}
              </p>
            )}
            {saved && !error && (
              <p role="status" className="mb-2 flex items-start gap-1.5 text-[13px] font-semibold text-good">
                <CheckIcon size={13} className="mt-0.5 shrink-0" /> {saved}
              </p>
            )}
            <p className="mb-2 text-[13px] text-paper-text-muted">
              <strong className="mr-1.5 font-display text-[18px] text-paper-text">{money(totals.total)}</strong>
              for {form.travellers || 1} {Number(form.travellers) > 1 ? "people" : "person"}
            </p>
            <div className="flex gap-2">
              <button type="button" onClick={seeIt} disabled={busy || opening} className="h-12 shrink-0 rounded-xl border border-paper-line-strong px-5 text-[14px] font-bold text-paper-text disabled:opacity-50">
                {opening ? "Opening…" : "Preview"}
              </button>
              <button type="button" onClick={send} disabled={busy || opening} className="h-12 min-w-0 flex-1 rounded-xl bg-accent px-3 text-[15px] font-bold text-white disabled:opacity-50">
                {lead.phone ? "Send on WhatsApp" : "Send by email"}
              </button>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
