import "server-only";

import crypto from "node:crypto";
import { createRecord, listRecords, removeRecord, updateRecord } from "@/lib/cms/records";
import { USERS, findForSignIn, hashPassword, publicUser } from "@/lib/cms/users";
import { permissionsForRole } from "@/lib/crm/schema";
import { PRACTICE_EMAIL, PRACTICE_SOURCE } from "@/lib/crm/practice-shared";
import { CONTACT } from "@/lib/site";

const HOUR = 3_600_000;

/** Three leads in three states, so every part of the assistant has something to work on. */
function practiceLeads(now) {
  return [
    {
      name: "Rahul Mehra (Practice)", destination: "Manali", dates: "January", groupSize: 4, budget: null,
      message: "Family trip to Manali, 4 nights 5 days. Please call.", status: "new",
      followUpAt: new Date(now).toISOString(), notes: [],
    },
    {
      name: "Neha Kapoor (Practice)", destination: "Kerala", dates: "February, flexible", groupSize: 2, budget: "around 35,000 each",
      message: "Honeymoon trip with one night on a houseboat.", status: "contacted",
      followUpAt: new Date(now - 48 * HOUR).toISOString(),
      notes: [{ body: "Asked to call later in the week.", at: new Date(now - 72 * HOUR).toISOString(), byId: null, byName: "Practice" }],
    },
    {
      name: "Amit Bansal (Practice)", destination: "Spiti", dates: "May", groupSize: 6, budget: null,
      message: "Six friends, road trip, want a customised plan.", status: "qualified",
      followUpAt: new Date(now + 24 * HOUR).toISOString(),
      notes: [{ body: "Wants homestays, not hotels.", at: new Date(now - 24 * HOUR).toISOString(), byId: null, byName: "Practice" }],
    },
  ];
}

async function clearLeads() {
  let kept = 0;
  for (const lead of await listRecords("leads")) {
    if (lead.source !== PRACTICE_SOURCE) continue;
    try {
      await removeRecord("leads", lead.id);
    } catch (error) {
      // Something real hangs off it (a listing, say); leave it rather than force it.
      kept += 1;
      console.error("[practice] lead kept", lead.id, error?.message);
    }
  }
  // Trips made from practice quotations, unless someone has since published one.
  for (const trip of (await listRecords("trips")) ?? []) {
    if (trip.source === PRACTICE_SOURCE && !trip.live) await removeRecord("trips", trip.id);
  }
  return kept;
}

/**
 * Create the practice salesperson, or reset it: new password, fresh leads.
 * The password is returned once and stored only as a hash.
 */
export async function setUpPractice({ actor, now = Date.now() } = {}) {
  const password = `${crypto.randomBytes(9).toString("base64url")}7a`;
  const fields = {
    name: "Practice Sales",
    role: "sales",
    permissions: permissionsForRole("sales"),
    status: "active",
    passwordHash: await hashPassword(password),
    monthlyTarget: 200000,
    approvedAt: new Date(now).toISOString(),
    approvedById: actor?.id ?? null,
    approvedByName: actor?.name ?? null,
  };
  const existing = await findForSignIn(PRACTICE_EMAIL);
  const user = existing
    ? await updateRecord(USERS, existing.id, fields)
    : await createRecord(USERS, { ...fields, email: PRACTICE_EMAIL, googleId: null, lastSignInAt: null });

  await clearLeads();
  for (const lead of practiceLeads(now)) {
    // Straight into the records, not captureLead: no customer record, no
    // alerts, no acknowledgement message. The number is our own WhatsApp line,
    // so a test call or WhatsApp reaches nobody else.
    await createRecord("leads", { ...lead, phone: CONTACT.phone2, email: null, source: PRACTICE_SOURCE, ownerId: user.id, receivedAt: new Date(now).toISOString() });
  }
  return { user: publicUser(user), email: PRACTICE_EMAIL, password };
}

/** Stop the account signing in and take its leads out of the CRM and reports. */
export async function removePractice() {
  const user = await findForSignIn(PRACTICE_EMAIL);
  if (!user) return { error: "There is no practice account." };
  await updateRecord(USERS, user.id, { status: "suspended" });
  return { user: publicUser(user), kept: await clearLeads() };
}
