import "server-only";

import { getLead, logCall, setStage, updateBrief } from "@/lib/crm/leads";
import { normaliseBrief } from "@/lib/crm/brief";
import { canSeeLead } from "@/lib/assistant/tools";
import { istInstant, updateProblem } from "@/lib/assistant/shared";

/**
 * Save a call update the person has approved, through the same functions the
 * lead screen uses, so the timeline, reports and reminders all see it.
 * Everything is checked before the first write.
 */
export async function applyCallUpdate(update, { actor }) {
  const lead = await getLead(update.leadId);
  if (!canSeeLead(actor, lead)) return { error: "You can't change that lead.", status: 403 };
  const problem = updateProblem(update);
  if (problem) return { error: problem, status: 400 };

  const facts = {};
  if (update.departureDate) facts.departureDate = update.departureDate;
  if (update.adults) facts.adults = update.adults;
  if (update.childAges) facts.children = update.childAges.map((age) => ({ age }));
  if (update.budgetAmount) Object.assign(facts, { budgetAmount: update.budgetAmount, budgetPerPerson: update.budgetPerPerson });
  if (update.hotelCategory || update.mealPlan) {
    const brief = normaliseBrief(lead.brief);
    facts.brief = { ...brief, hotelCategory: update.hotelCategory ?? brief.hotelCategory, mealPlan: update.mealPlan ?? brief.mealPlan };
  }
  if (Object.keys(facts).length) {
    const saved = await updateBrief(lead.id, facts, { actor });
    if (saved.error) return { error: saved.error, status: 400 };
  }

  const called = await logCall(lead.id, {
    outcome: update.outcome,
    note: update.note,
    followUpAt: update.followUpAt ? istInstant(update.followUpAt) : undefined,
    actor,
  });
  if (called.error) return { error: called.error, status: 400 };

  // A first conversation moves a new lead on even if nobody said so.
  const stage = update.stage ?? (update.outcome === "connected" && (lead.status ?? "new") === "new" ? "contacted" : null);
  if (stage) {
    const staged = await setStage(lead.id, stage, { actor, lostReason: update.lostReason });
    if (staged.error) return { error: staged.error, status: 400 };
  }
  return { lead: await getLead(lead.id) };
}
