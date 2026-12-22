import "server-only";

import { listRecords } from "@/lib/cms/records";
import { getLead } from "@/lib/crm/leads";
import { getQuotation } from "@/lib/crm/quotations";
import { PRACTICE_SOURCE } from "@/lib/crm/practice-shared";
import { money, userCan } from "@/lib/crm/schema";
import { getDestinations, getTrips } from "@/lib/cms/catalogue";
import { TRIPS, createTripFrom } from "@/lib/cms/trips";
import { TripContentSchema } from "@/lib/trip-model";

/**
 * A good quotation becomes a trip anyone can sell (backlog #135).
 *
 * It copies the plan, never the customer: any sentence carrying their name,
 * company, phone or email is left out, and the notes, dates, lines and costs
 * are not read at all. The result is a DRAFT. Someone who looks after the
 * website reads it and presses Publish, so a miss here is not yet public.
 */

const letters = (text) => `(?<![\\p{L}\\p{M}\\p{N}])${text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?![\\p{L}\\p{M}\\p{N}])`;

/** A test for "this text could identify the customer". */
export function customerIn(lead, destination = "") {
  const places = String(destination).toLowerCase();
  const words = `${lead?.name ?? ""} ${lead?.company ?? ""}`
    .split(/[^\p{L}\p{M}\p{N}]+/u)
    .filter((w) => w.length >= 3 && !/^(practice|mrs|the|and|pvt|ltd|private|limited|travel|travels|tours?|family|group)$/i.test(w))
    .filter((w) => !places.includes(w.toLowerCase()));
  const named = words.length ? new RegExp(words.map(letters).join("|"), "iu") : null;
  return (text) => Boolean(named?.test(text)) || /\S+@\S+\.\S+/.test(text) || /(?:\d[\s-]?){10,}/.test(text);
}

const words = (text) => String(text ?? "").toLowerCase().split(/[^\p{L}\p{M}\p{N}]+/u).filter((w) => w.length > 3);

/** The trip a quotation would become. Pure, so the card and the save agree. */
export function tripContentFrom(quotation, lead, similar = []) {
  const destination = String(quotation.destination || quotation.itinerary?.destination || lead?.destination || "").trim() || "To be decided";
  const isCustomer = customerIn(lead, destination);
  const clean = (text, max) =>
    String(text ?? "").split(/(?<=[.!?।])(?<!\b(?:mr|mrs|ms|dr|shri|smt)\.)\s+/i).filter((s) => s && !isCustomer(s)).join(" ").trim().slice(0, max);
  const lines = (list) => (list ?? []).filter((l) => !isCustomer(l)).map((l) => clean(l, 400)).filter(Boolean);

  const plan = quotation.itinerary?.days ?? [];
  const count = Number(quotation.durationDays) || plan.length || null;
  const title = String(quotation.title ?? "").replace(/\s*[—–-]\s*proposal\s*$/i, "").trim();
  const name = title.length >= 3 && !isCustomer(title) ? title : `${destination}${count ? `, ${count} days` : ""}`;
  const summary = clean(quotation.summary, 400);

  return TripContentSchema.parse({
    title: name.slice(0, 120),
    destination: (isCustomer(destination) ? "To be decided" : destination).slice(0, 160),
    region: similar[0]?.region ?? "India",
    theme: similar[0]?.theme ?? "Culture",
    duration: count ? (count > 1 ? `${count - 1}N / ${count}D` : "1 day") : "To be decided",
    summary: summary.length >= 10 ? summary : `${destination}${count ? ` in ${count} days` : ""}, planned around your dates.`.slice(0, 400),
    days: plan.slice(0, 40).map((d, i) => {
      const parts = [d.morning, d.afternoon, d.evening].filter(Boolean);
      const heading = clean(d.title, 120);
      return { day: d.day ?? i + 1, title: heading || `Day ${d.day ?? i + 1}`, detail: clean((parts.length ? parts : [d.summary]).join(" "), 1200) };
    }),
    inclusions: lines(quotation.inclusions).slice(0, 40),
    exclusions: lines(quotation.exclusions).slice(0, 40),
    fromPrice: Math.round(Number(quotation.perPerson) || 0),
  });
}

/** May this person see this quotation? Their own, or anyone's if they see the team. */
export function canSeeQuotation(user, quotation) {
  return Boolean(quotation) && userCan(user, "quotations.read") && (userCan(user, "team.read") || !quotation.ownerId || quotation.ownerId === user.id);
}

export const canProposeTrip = (user) => userCan(user, "quotations.write") || userCan(user, "catalogue.write");

/** What would be made, what it might repeat, and whether it was made already. */
export async function previewTrip(quotationId, user) {
  const quotation = quotationId ? await getQuotation(quotationId) : null;
  if (!canProposeTrip(user) || !canSeeQuotation(user, quotation)) return { error: "No such quotation, or it isn't theirs.", status: 404 };
  const [lead, group, custom, records] = await Promise.all([
    getLead(quotation.leadId), getTrips(), getDestinations(), listRecords(TRIPS),
  ]);
  const made = (records ?? []).find((t) => t.sourceRef === quotation.id) ?? null;
  const wanted = new Set(words(quotation.destination || lead?.destination));
  const similar = [...custom, ...group].filter((t) => words(`${t.title} ${t.destination}`).some((w) => wanted.has(w))).slice(0, 3);
  const content = tripContentFrom(quotation, lead, similar);
  const practice = lead?.source === PRACTICE_SOURCE;
  if (practice) content.title = `${content.title.slice(0, 108)} (Practice)`;
  return {
    quotation, content, practice, made,
    rows: [
      ["Trip", content.title],
      ["Length", content.duration],
      ["From", content.fromPrice ? `${money(content.fromPrice)} per person, with GST` : "No price"],
      ["Day plan", content.days.length ? `${content.days.length} days` : "None in this quotation; add it before publishing"],
      ["Removed", "Customer's details and dates"],
      ...(similar.length ? [["Similar", similar.map((t) => t.title).join(", ")]] : []),
    ].map(([label, value]) => ({ label, value })),
  };
}

export async function tripFromQuotation(quotationId, user) {
  const preview = await previewTrip(quotationId, user);
  if (preview.error) return preview;
  if (preview.made) return { trip: preview.made, already: true };
  return createTripFrom(preview.content, { source: preview.practice ? PRACTICE_SOURCE : "quotation", sourceRef: quotationId, actor: user });
}
