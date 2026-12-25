import { getLead } from "@/lib/crm/leads";
import { canSeeLead } from "@/lib/crm/scope";
import { z } from "zod";
import { authorise } from "@/lib/cms/auth";
import "@/lib/crm";
import { addNote, captureLead, findOpenLead, logCall, setFollowUp, setStage, transfer } from "@/lib/crm/leads";
import { listUsers } from "@/lib/cms/users";
import { MANUAL_SOURCES } from "@/lib/marketplace/leads-shared";
import { filterLeads } from "@/lib/crm/workspace";
import {
  CALL_OUTCOME_VALUES,
  LEAD_STAGE_VALUES,
  LOST_REASONS,
  seesEveryLead,
  seesSaleMoney,
  userCan,
} from "@/lib/crm/schema";

export const dynamic = "force-dynamic";

/** Refuses a lead that belongs to a colleague, before anything is changed. */
async function notTheirs(user, id) {
  return canSeeLead(user, await getLead(id)) ? null : Response.json({ message: "No such lead." }, { status: 404 });
}


const PatchSchema = z.object({
  id: z.string().min(1).max(80),
  status: z.enum(LEAD_STAGE_VALUES).optional(),
  followUpAt: z.string().max(40).nullable().optional(),
  lostReason: z.enum(LOST_REASONS).optional(),
  note: z.string().max(2000).optional(),
  // A logged call sets the next follow-up from the outcome, so it is handled
  // before the stage and follow-up branches below — otherwise a request
  // carrying both would set the date twice, by two different rules.
  callOutcome: z.enum(CALL_OUTCOME_VALUES).optional(),
});

const TransferSchema = z.object({
  id: z.string().min(1).max(80),
  toUserId: z.string().min(1).max(80),
  reason: z.string().min(3).max(500),
});

export async function GET(request) {
  const { user, denied } = await authorise("leads.read");
  if (denied) return denied;

  const params = new URL(request.url).searchParams;

  // Scope is enforced HERE, not in the UI. Without team.read a salesperson
  // sees only their own pipeline however they edit the query string.
  const scopeToOwner = seesEveryLead(user) ? null : user.id;

  const result = await filterLeads({
    scopeToOwner,
    ownerId: params.get("owner") && params.get("owner") !== "any" ? params.get("owner") : null,
    stages: params.get("stage") && params.get("stage") !== "any" ? [params.get("stage")] : null,
    due: params.get("due"),
    money: params.get("money"),
    source: params.get("source"),
    search: params.get("q"),
  });

  if (!seesSaleMoney(user)) {
    return Response.json({ ...result, leads: result.leads.map((lead) => ({ ...lead, outstanding: 0 })) });
  }
  return Response.json(result);
}

export async function PATCH(request) {
  const { user, denied } = await authorise("leads.write");
  if (denied) return denied;

  const parsed = PatchSchema.safeParse(await request.json().catch(() => ({})));
  if (!parsed.success) {
    const first = parsed.error.issues[0];
    return Response.json(
      { message: first ? `${first.path.join(".")}: ${first.message}` : "That didn't look right." },
      { status: 400 }
    );
  }

  const { id, status, followUpAt, lostReason, note, callOutcome } = parsed.data;
  const refused = await notTheirs(user, id);
  if (refused) return refused;
  let lead = null;

  // Logging a call is a complete action on its own: it writes the note, records
  // the outcome for reporting, and sets the next follow-up. Handled first and
  // exclusively so the generic followUpAt branch below cannot overwrite the
  // date the outcome just chose.
  if (callOutcome) {
    const result = await logCall(id, { outcome: callOutcome, note, followUpAt, actor: user });
    if (result.error) return Response.json({ message: result.error }, { status: 400 });

    // A stage sent alongside a call is still applied — "spoke to them, they are
    // qualified" is one thought, and making it two requests loses half of them.
    if (status) {
      const staged = await setStage(id, status, { actor: user, lostReason });
      if (staged.error) return Response.json({ message: staged.error }, { status: 400 });
      return Response.json({ lead: staged.lead, suggestsLost: result.suggestsLost });
    }
    return Response.json({ lead: result.lead, suggestsLost: result.suggestsLost });
  }

  // Stage and follow-up move together — "called, ringing back Thursday" is one
  // thought and setStage carries the date so it cannot be half-applied.
  if (status) {
    const result = await setStage(id, status, { actor: user, lostReason, note, followUpAt });
    if (result.error) return Response.json({ message: result.error }, { status: 400 });
    lead = result.lead;
  } else if (followUpAt !== undefined) {
    const result = await setFollowUp(id, followUpAt, { actor: user });
    if (result.error) return Response.json({ message: result.error }, { status: 400 });
    lead = result.lead;
  }

  // A note alongside a stage change is already attached by setStage; this is
  // the note-only case.
  if (note?.trim() && !status) {
    const result = await addNote(id, note, { actor: user });
    if (result.error) return Response.json({ message: result.error }, { status: 400 });
    lead = result.lead;
  }

  if (!lead) return Response.json({ message: "Nothing to change." }, { status: 400 });
  return Response.json({ lead });
}

export async function PUT(request) {
  const { user, denied } = await authorise("leads.write");
  if (denied) return denied;

  const parsed = TransferSchema.safeParse(await request.json().catch(() => ({})));
  if (!parsed.success) {
    return Response.json(
      { message: parsed.error.issues[0]?.message ?? "Say why you are transferring it." },
      { status: 400 }
    );
  }

  const { id, toUserId, reason } = parsed.data;
  const refused = await notTheirs(user, id);
  if (refused) return refused;
  const result = await transfer(id, toUserId, { actor: user, reason });
  if (result.error) return Response.json({ message: result.error }, { status: 400 });

  return Response.json({ lead: result.lead });
}

const AddSchema = z
  .object({
    name: z.string().trim().min(2, "Add their name.").max(120),
    phone: z.string().trim().max(30).optional().default(""),
    email: z.string().trim().max(160).optional().default(""),
    destination: z.string().trim().max(120).optional().default(""),
    dates: z.string().trim().max(120).optional().default(""),
    groupSize: z.union([z.number(), z.string()]).optional(),
    message: z.string().trim().max(2000).optional().default(""),
    source: z.enum(MANUAL_SOURCES.map((s) => s.value)),
    departureDate: z.union([z.literal(""), z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use a date like 2027-06-15.")]).optional().default(""),
    // Added from the New quotation screen: whoever is quoting keeps the lead.
    forQuote: z.boolean().optional().default(false),
    // Theirs is a colleague's customer, and they chose to pass the message on.
    tellOwner: z.boolean().optional().default(false),
  })
  .refine((v) => v.phone.replace(/\D/g, "").length >= 10 || v.email.includes("@"), {
    message: "Add a phone number or an email.",
  });

/**
 * A lead staff add by hand: a phone call, a walk-in, an Instagram DM, a
 * referral or a Meta lead sheet. It goes through the same capture as the
 * website, so a repeat merges into the lead already there.
 *
 * Whoever adds it keeps it when they only see their own leads: it used to go
 * to the next person in turn, and the one who took the call was sent back to
 * the list, unable to open what they had just typed.
 */
export async function POST(request) {
  const { user, denied } = await authorise("leads.write");
  if (denied) return denied;
  const parsed = AddSchema.safeParse(await request.json().catch(() => ({})));
  if (!parsed.success) {
    return Response.json({ message: parsed.error.issues[0]?.message ?? "Check the details." }, { status: 400 });
  }
  const v = parsed.data;
  const size = Number.parseInt(String(v.groupSize ?? ""), 10);

  const open = await findOpenLead(v);
  const theirs = open && !canSeeLead(user, open);
  if (theirs && !v.tellOwner) {
    const holder = (await listUsers()).find((u) => u.id === open.ownerId);
    return Response.json(
      { message: `${holder?.name ?? "A colleague"} already has an open enquiry from this customer.`, heldBy: holder?.name ?? "a colleague" },
      { status: 409 }
    );
  }

  const keeps = (v.forQuote && userCan(user, "quotations.write")) || !seesEveryLead(user);
  const lead = await captureLead({
    name: v.name,
    phone: v.phone || null,
    email: v.email || null,
    destination: v.destination || null,
    dates: v.dates || null,
    groupSize: Number.isInteger(size) && size > 0 && size <= 500 ? size : null,
    message: [v.message, `Added by ${user.name ?? user.email}`].filter(Boolean).join("\n"),
    source: v.source,
    departureDate: v.departureDate || null,
    visitId: null,
  }, {
    ownerId: keeps ? user.id : null,
    // They are on the phone with us or at the desk, and the quotation is the
    // next thing they get. "We have your enquiry" on top of it is noise.
    quietForCustomer: v.forQuote,
    actor: user,
  });
  if (theirs) return Response.json({ passedOn: true });
  return Response.json({ lead, existed: Boolean(open) });
}
