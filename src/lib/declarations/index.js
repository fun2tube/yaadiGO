import "server-only";

import crypto from "node:crypto";
import { createRecord, listRecords } from "@/lib/cms/records";
import { OWN_TRIPS, ownSlug } from "@/lib/vendors/yaadigo-own";

/** Signed declarations, one document each (db/repository.ts maps it). */
export const DECLARATIONS = "medicalDeclarations";

/**
 * Trips whose travellers sign the declaration, keyed by the trip's page slug.
 * Read from the trip files, so a new trek that sets
 * `medicalDeclaration.required` gets a signing link with no code change.
 */
export function declarationTrips() {
  return Object.fromEntries(
    OWN_TRIPS.filter((raw) => raw.medicalDeclaration?.required).map((raw) => [
      ownSlug(raw),
      { slug: ownSlug(raw), title: `${raw.name} from Dehradun`, minAge: raw.minAge ?? 10, maxAltitude: raw.altitude },
    ]),
  );
}

export function declarationTrip(slug) {
  return declarationTrips()[slug] ?? null;
}

/** Short reference the traveller can quote: MD- and 8 hex characters. */
function newRef() {
  return `MD-${crypto.randomBytes(4).toString("hex").toUpperCase()}`;
}

export async function saveDeclaration(trip, value, { userAgent = null } = {}) {
  const ref = newRef();
  const record = {
    ref,
    tripSlug: trip.slug,
    tripTitle: trip.title,
    ...value,
    signedAt: new Date().toISOString(),
    userAgent: userAgent ? String(userAgent).slice(0, 300) : null,
  };
  await createRecord(DECLARATIONS, record);
  return record;
}

/** Newest first, for the trip team. */
export async function listDeclarations() {
  const rows = (await listRecords(DECLARATIONS)) ?? [];
  return [...rows].sort((a, b) => String(b.signedAt).localeCompare(String(a.signedAt)));
}
