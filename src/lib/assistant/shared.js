/**
 * The one thing the assistant can change: a lead, after a call.
 *
 * The model fills this in from what the salesperson said, the screen shows it,
 * and only the person's own tap on Save sends it to the server. The same
 * schema checks it both times. Safe to import from the browser.
 */
import { z } from "zod";
import {
  CALL_OUTCOME_VALUES,
  LOST_REASONS,
  callOutcome,
  LEAD_STAGES,
} from "@/lib/crm/schema";
import {
  HOTEL_CATEGORY_VALUES,
  MEAL_PLAN_VALUES,
  hotelCategoryLabel,
  mealPlanLabel,
  travellerSummary,
} from "@/lib/crm/brief";

// "Won" comes from a booking and "quoted" from sending a quotation, so
// neither can be claimed by talking.
export const ASSISTANT_STAGES = ["contacted", "qualified", "negotiating", "lost"];

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const realDate = (v) => {
  const d = new Date(`${v.slice(0, 10)}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v.slice(0, 10);
};

export const CallUpdateSchema = z.object({
  leadId: z.string().min(1).max(80),
  outcome: z.enum(CALL_OUTCOME_VALUES).describe("What happened on the call"),
  note: z.string().trim().min(1).max(1500).describe("What was said, in one to three short English sentences. Only facts the salesperson gave."),
  followUpAt: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}T([01]\d|2[0-3]):[0-5]\d$/)
    .refine(realDate, "Not a real date")
    .optional()
    .describe("When to call next, India time, as YYYY-MM-DDTHH:mm. Leave out if they did not say."),
  stage: z.enum(ASSISTANT_STAGES).optional().describe("Only if the call clearly moved the lead"),
  lostReason: z.enum(LOST_REASONS).optional().describe("Required when stage is lost"),
  departureDate: isoDate.refine(realDate, "Not a real date").optional().describe("Travel date, only if an actual date was given"),
  adults: z.number().int().min(1).max(200).optional(),
  childAges: z.array(z.number().int().min(0).max(17)).max(12).optional(),
  budgetAmount: z.number().int().min(500).max(50_000_000).optional().describe("Rupees"),
  budgetPerPerson: z.boolean().optional().describe("true if the budget is per person, false if for the whole group"),
  hotelCategory: z.enum(HOTEL_CATEGORY_VALUES).optional(),
  mealPlan: z.enum(MEAL_PLAN_VALUES).optional(),
  whatsappMessage: z.string().trim().max(900).optional().describe("A short message to the customer, for the salesperson to send themselves"),
});

/** "2026-12-24T16:00" on the desk's clock → an instant. */
export const istInstant = (local) => new Date(`${local}:00+05:30`).toISOString();

/** What is wrong with it beyond its shape, or null. */
export function updateProblem(update, now = Date.now()) {
  if (update.stage === "lost" && !update.lostReason) return "Choose why this lead was lost.";
  if (callOutcome(update.outcome)?.needsDate && !update.followUpAt) return "When did they ask you to call back?";
  if (update.followUpAt && new Date(istInstant(update.followUpAt)).getTime() < now - 5 * 60_000) return "That follow-up time has already passed.";
  if (update.budgetAmount !== undefined && update.budgetPerPerson === undefined) return "Is the budget per person or for the whole group?";
  return null;
}

/** The rows shown on the confirm card. */
export function describeUpdate(update) {
  const rows = [["Call", callOutcome(update.outcome)?.label], ["Note", update.note]];
  if (update.stage) {
    const label = LEAD_STAGES.find((s) => s.value === update.stage)?.label;
    rows.push(["Stage", update.lostReason ? `${label} (${update.lostReason})` : label]);
  }
  if (update.followUpAt) {
    rows.push([
      "Next call",
      new Date(istInstant(update.followUpAt)).toLocaleString("en-IN", {
        weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit", timeZone: "Asia/Kolkata",
      }),
    ]);
  } else {
    const days = callOutcome(update.outcome)?.nextDays;
    if (days && update.stage !== "lost") rows.push(["Next call", `In ${days} day${days === 1 ? "" : "s"} (no date was given)`]);
  }
  if (update.departureDate) rows.push(["Travel date", update.departureDate]);
  const people = travellerSummary({ adults: update.adults, children: update.childAges?.map((age) => ({ age })) });
  if (people) rows.push(["Travellers", people]);
  if (update.budgetAmount) rows.push(["Budget", `₹${update.budgetAmount.toLocaleString("en-IN")} ${update.budgetPerPerson ? "per person" : "in total"}`]);
  if (update.hotelCategory) rows.push(["Hotel", hotelCategoryLabel(update.hotelCategory)]);
  if (update.mealPlan) rows.push(["Meals", mealPlanLabel(update.mealPlan)]);
  return rows.map(([label, value]) => ({ label, value }));
}
