import { canSeeLead, canSeeQuotation, quotationFor } from "@/lib/crm/scope";
import { getLead } from "@/lib/crm/leads";
import { z } from "zod";
import { authorise } from "@/lib/cms/auth";
import "@/lib/crm";
import {
  createQuotation,
  decide,
  getQuotation,
  listQuotations,
  sendQuotation,
  updateDraft,
  reviseQuotation,
  discardDraft,
  setPresentation,
} from "@/lib/crm/quotations";
import { setStage } from "@/lib/crm/leads";
import { approveQuotation, setAdvance } from "@/lib/crm/quote-pay";
import { openBookingForLead } from "@/lib/crm/convert";
import { QUOTE_LINE_KIND_VALUES } from "@/lib/crm/schema";

export const dynamic = "force-dynamic";

/** What went wrong, in words for the person typing. The field's own path meant nothing to them. */
const FIELD_WORDS = {
  unitPrice: "Check the price. It is too high or not a number.",
  unitCost: "Check the cost. It is too high or not a number.",
  quantity: "A line can be counted up to 60 times.",
  label: "Every price line needs a short name.",
  travellers: "A quotation can be for 1 to 60 people.",
  durationDays: "A trip can be 1 to 60 days.",
  taxPercent: "GST can be 0 to 40%.",
  discount: "Check the discount.",
  title: "The title is too long.",
  summary: "The words at the top are too long.",
  terms: "The terms are too long.",
  advance: "Check the advance. It has to be whole rupees.",
};
const plainly = (issue) =>
  FIELD_WORDS[issue?.path.findLast((p) => typeof p === "string")] ??
  (issue?.path.length ? `${issue.path.join(".")}: ${issue.message}` : "That update didn't look right.");

const LineSchema = z.object({
  kind: z.enum(QUOTE_LINE_KIND_VALUES).optional(),
  label: z.string().min(1).max(160),
  detail: z.string().max(300).nullable().optional(),
  quantity: z.number().int().min(1).max(60),
  unitPrice: z.number().min(0).max(10000000),
  // What we pay the supplier. Omitted here originally, which meant zod
  // stripped it and every quotation reported 100% margin — a number that
  // would have told a salesperson they had unlimited room to discount.
  unitCost: z.number().min(0).max(10000000).optional(),
  perPerson: z.boolean(),
  confidence: z.enum(["known", "estimate", "placeholder"]).optional(),
});

const DraftSchema = z.object({
  title: z.string().max(120).optional(),
  summary: z.string().max(2000).optional(),
  destination: z.string().max(160).optional(),
  durationDays: z.number().int().min(1).max(60).nullable().optional(),
  startDate: z.string().max(40).nullable().optional(),
  travellers: z.number().int().min(1).max(60).optional(),
  discount: z.number().min(0).optional(),
  taxPercent: z.number().min(0).max(40).optional(),
  // What they pay first, in rupees. Null is the usual half.
  advance: z.number().int().min(1).max(10000000).nullable().optional(),
  lines: z.array(LineSchema).min(1).max(40),
  // As long as a trip on the website may have, since they are copied from one.
  inclusions: z.array(z.string().max(400)).max(40).optional(),
  exclusions: z.array(z.string().max(400)).max(40).optional(),
  terms: z.string().max(4000).nullable().optional(),
  validUntil: z.string().max(40).nullable().optional(),
  // The day-by-day, from the AI planner or the quote drafter. It MUST be
  // declared here or zod strips it silently on the way in and every quotation
  // prints as a table of money with no plan — the same failure mode as
  // `unitCost` above, which cost us every margin figure in the system.
  itinerary: z
    .object({
      title: z.string().max(160).nullable().optional(),
      destination: z.string().max(160).nullable().optional(),
      durationDays: z.number().int().min(1).max(60).nullable().optional(),
      days: z
        .array(
          z
            .object({
              day: z.number().int().min(1).max(60),
              // "Days 2–3" on a customised trip.
              to: z.number().int().min(1).max(60).optional(),
              title: z.string().max(160).optional(),
              summary: z.string().max(1500).nullable().optional(),
              morning: z.string().max(1500).nullable().optional(),
              afternoon: z.string().max(1500).nullable().optional(),
              evening: z.string().max(1500).nullable().optional(),
              imageId: z.string().max(120).nullable().optional(),
              imageUrl: z.string().max(600).nullable().optional(),
            })
            .passthrough()
        )
        .max(60),
      // The published trip it was copied from.
      from: z.object({ kind: z.string().max(20), slug: z.string().max(120), title: z.string().max(160) }).nullable().optional(),
    })
    .nullable()
    .optional(),
  // The photos chosen beside the day plan. Nothing else of the presentation
  // is written from the price form.
  content: z
    .object({
      heroImageId: z.string().max(120).nullable().optional(),
      heroImageUrl: z.string().max(600).nullable().optional(),
      tripPhotos: z
        .array(z.object({ id: z.string().max(120).nullable().optional(), url: z.string().max(600).nullable().optional(), alt: z.string().max(300).nullable().optional() }))
        .max(12)
        .optional(),
      dayPhotos: z.boolean().optional(),
      planKept: z.boolean().optional(),
    })
    .optional(),
});

/**
 * Move the lead along with its quotation, unless it is already a booking. A
 * booked customer asking for a change is still booked: sending them v3 used
 * to drop the lead from Won back to Quoted.
 */
async function moveLead(leadId, stage, actor) {
  try {
    const lead = await getLead(leadId);
    if (!lead || (lead.status === "won" && (await openBookingForLead(leadId)))) return;
    await setStage(leadId, stage, { actor });
  } catch (error) {
    console.error(`[quotations] lead ${leadId} not moved to ${stage}:`, error?.message ?? error);
  }
}

export async function GET(request) {
  const { user, denied } = await authorise("quotations.read");
  if (denied) return denied;

  const params = new URL(request.url).searchParams;
  const id = params.get("id");

  if (id) {
    const quotation = await getQuotation(id);
    if (!canSeeQuotation(user, quotation)) return Response.json({ message: "No such quotation." }, { status: 404 });
    return Response.json({ quotation: quotationFor(user, quotation) });
  }

  // Sales see their own by default; a manager or admin sees everything.
  const mine = params.get("mine") === "1";
  const quotations = await listQuotations({
    leadId: params.get("leadId") ?? undefined,
    status: params.get("status") ?? undefined,
    ownerId: mine ? user.id : undefined,
  });

  return Response.json({ quotations: quotations.filter((q) => canSeeQuotation(user, q)).map((q) => quotationFor(user, q)) });
}

export async function POST(request) {
  const { user, denied } = await authorise("quotations.write");
  if (denied) return denied;

  const body = await request.json().catch(() => ({}));
  const parsed = z.object({ leadId: z.string().min(1), draft: DraftSchema }).safeParse(body);
  if (!parsed.success) {
    const first = parsed.error.issues[0];
    return Response.json(
      { message: plainly(first) },
      { status: 400 }
    );
  }

  if (!canSeeLead(user, await getLead(parsed.data.leadId))) return Response.json({ message: "No such lead." }, { status: 404 });
  const result = await createQuotation({ ...parsed.data, actor: user });
  if (result.error) return Response.json({ message: result.error }, { status: 400 });
  // Being quoted means somebody has spoken to them. Left at New, the lead was
  // reported as "not called yet" while its quotation was being written.
  if (((await getLead(parsed.data.leadId))?.status ?? "new") === "new") await moveLead(parsed.data.leadId, "contacted", user);
  return Response.json({ quotation: result.quotation });
}

export async function PATCH(request) {
  const { user, denied } = await authorise("quotations.write");
  if (denied) return denied;

  const body = await request.json().catch(() => ({}));
  const parsed = z
    .object({
      id: z.string().min(1),
      action: z.enum(["save", "send", "approve", "reject", "revise", "discard", "presentation", "advance"]),
      advance: z.number().int().min(1).max(10000000).nullable().optional(),
      // For a customer we have no address for yet.
      email: z.string().trim().max(160).optional(),
      draft: DraftSchema.optional(),
      content: z.record(z.string(), z.unknown()).optional(),
      note: z.string().max(1000).optional(),
    })
    .safeParse(body);

  if (!parsed.success) {
    const first = parsed.error.issues[0];
    return Response.json(
      { message: plainly(first) },
      { status: 400 }
    );
  }

  const { id, action, draft, note, content, advance, email } = parsed.data;
  if (!canSeeQuotation(user, await getQuotation(id))) return Response.json({ message: "No such quotation." }, { status: 404 });

  if (action === "presentation") {
    // Allowed even once sent: template, images and the overview are
    // presentation, not the offer. No figure is reachable from here — the
    // schema above has no money fields — so the immutability that matters is
    // intact.
    const result = await setPresentation(id, content ?? {}, { actor: user });
    if (result.error) return Response.json({ message: result.error }, { status: 400 });
    return Response.json({ quotation: result.quotation });
  }

  if (action === "save") {
    if (!draft) return Response.json({ message: "Nothing to save." }, { status: 400 });
    const result = await updateDraft(id, draft, { actor: user });
    if (result.error) return Response.json({ message: result.error }, { status: 409 });
    return Response.json({ quotation: result.quotation });
  }

  if (action === "discard") {
    const result = await discardDraft(id, { actor: user });
    if (result.error) return Response.json({ message: result.error }, { status: 409 });
    return Response.json({ quotation: result.quotation });
  }

  if (action === "revise") {
    const from = await getQuotation(id);
    const booking = await openBookingForLead(from?.leadId);
    // On a custom trip the desk may have settled the date on the booking since.
    const startDate = booking && !booking.departureId ? booking.departureStart ?? undefined : undefined;
    const result = await reviseQuotation(id, { actor: user, startDate });
    if (result.error) return Response.json({ message: result.error, draftId: result.draftId ?? null }, { status: 409 });
    return Response.json({ quotation: result.quotation });
  }

  if (action === "send") {
    // What is on the screen is what goes. The edits were posted with the send
    // and dropped here, so the customer got the last saved price.
    if (draft) {
      const kept = await updateDraft(id, draft, { actor: user });
      if (kept.error) return Response.json({ message: kept.error }, { status: 409 });
    }
    const result = await sendQuotation(id, { actor: user, email });
    if (result.error) return Response.json({ message: result.error, needsEmail: result.needsEmail ?? false }, { status: 409 });

    // Sending a quotation IS the lead moving to "quoted". Leaving the desk to
    // remember that separately is how a pipeline stops reflecting reality.
    await moveLead(result.quotation.leadId, "quoted", user);

    return Response.json({ quotation: result.quotation });
  }

  if (action === "advance") {
    const result = await setAdvance(id, { amount: advance ?? null, actor: user });
    if (result.error) return Response.json({ message: result.error }, { status: 409 });
    return Response.json({ quotation: result.quotation, advance: result.advance });
  }

  if (action === "approve") {
    const said = await approveQuotation(id, { actor: user, note });
    if (said.error) return Response.json({ message: said.error }, { status: 409 });
    return Response.json({ quotation: said.quotation, ...(said.booking ? { booking: said.booking } : { warning: said.warning }) });
  }

  const result = await decide(id, "rejected", { actor: user, note });
  if (result.error) return Response.json({ message: result.error }, { status: 409 });

  await moveLead(result.quotation.leadId, "negotiating", user);
  return Response.json({ quotation: result.quotation });
}
