"use server";

import crypto from "node:crypto";
import { headers } from "next/headers";
import { declarationTrip, saveDeclaration } from "@/lib/declarations";
import { validateDeclaration } from "@/lib/declarations/shared";

/** Sign the medical declaration for a trek. Used with useActionState. */
export async function signDeclaration(_previous, formData) {
  const trip = declarationTrip(String(formData.get("trip") ?? ""));
  if (!trip) return { ok: false, errors: { form: "This declaration link is not valid. Ask YaadiGo for a new one." } };

  // A filled hidden field is a bot.
  if (String(formData.get("website") ?? "").trim()) return { ok: true, ref: null };

  const { errors, value } = validateDeclaration(formData, { minAge: trip.minAge });
  // React clears a form after its action runs: hand the answers back so the
  // traveller only fixes the field that was wrong instead of starting over.
  const values = Object.fromEntries(
    [...formData.entries()].filter(([k, v]) => typeof v === "string" && !k.startsWith("$") && k !== "website").map(([k, v]) => [k, v.slice(0, 1500)]),
  );
  // `attempt` changes on every try: the form remounts with these values.
  const attempt = crypto.randomUUID();
  if (errors) return { ok: false, errors, values, attempt };

  try {
    const record = await saveDeclaration(trip, value, { userAgent: (await headers()).get("user-agent") });
    return { ok: true, ref: record.ref, name: record.name, departureDate: record.departureDate };
  } catch (error) {
    console.error("[declaration] could not save:", error?.message ?? error);
    return { ok: false, errors: { form: "We couldn't save that. Please try again, or WhatsApp us." }, values, attempt };
  }
}
