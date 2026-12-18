// The medical and fitness declaration travellers sign online before a trek
// (Pankaj, Dec 18, 2026: "only a signed declaration", no doctor's certificate).
//
// Shared by the form (client) and the server action, so both check the same
// rules. Health answers are sensitive: they are stored for the trip team only,
// never shown on the public site, and the page is kept out of search.

export const CONDITIONS = [
  { id: "heart", label: "Heart condition or chest pain" },
  { id: "bp", label: "High or low blood pressure" },
  { id: "breathing", label: "Asthma or another breathing problem" },
  { id: "diabetes", label: "Diabetes" },
  { id: "epilepsy", label: "Epilepsy, fits or fainting" },
  { id: "surgery", label: "Surgery, a fracture or a serious injury in the last 12 months" },
  { id: "pregnancy", label: "Pregnancy" },
  { id: "altitude", label: "Altitude sickness on an earlier trip" },
  { id: "medication", label: "Medicine you take regularly" },
  { id: "allergy", label: "Allergies (food, medicine, insects)" },
];

export const CONFIRMATIONS = [
  {
    id: "truthful",
    label: "My answers are true and complete. I have not left out any condition that could affect me on a high-altitude trek.",
  },
  {
    id: "fit",
    label: "I am fit for a moderate trek of several hours a day up to 3,810 m, in snow and cold.",
  },
  {
    id: "leader",
    label: "I will follow the trek leader's instructions, and accept their decision if they ask me not to go higher or to turn back for my safety.",
  },
  {
    id: "risk",
    label: "I understand trekking has risks, that medical and evacuation costs are mine, and I have read YaadiGo's terms for this trip.",
  },
];

const MAX = { name: 120, phone: 24, email: 160, ref: 40, details: 1500, signature: 120 };
const clean = (v, max) => (typeof v === "string" ? v.trim().replace(/\s+/g, " ").slice(0, max) : "");
const phoneOk = (v) => {
  const digits = v.replace(/\D/g, "");
  return digits.length >= 8 && digits.length <= 15;
};
const emailOk = (v) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v);
const sameName = (a, b) => a.toLowerCase().replace(/[^a-z\u0900-\u097f]/g, "") === b.toLowerCase().replace(/[^a-z\u0900-\u097f]/g, "");

/**
 * Check a submitted form. `get(name)` and `getAll(name)` read it (FormData
 * shaped). Returns `{ errors }` or `{ value }`, never both.
 */
export function validateDeclaration(form, { minAge = 10 } = {}) {
  const get = (k) => form.get(k);
  const errors = {};

  const name = clean(get("name"), MAX.name);
  if (name.length < 2) errors.name = "Write your full name.";

  const age = Number(get("age"));
  if (!Number.isInteger(age) || age < 1 || age > 100) errors.age = "Write your age in years.";
  else if (age < minAge) errors.age = `The minimum age for this trek is ${minAge}.`;

  const phone = clean(get("phone"), MAX.phone);
  if (!phoneOk(phone)) errors.phone = "Write a phone number we can reach you on.";
  const email = clean(get("email"), MAX.email);
  if (email && !emailOk(email)) errors.email = "That email address doesn't look right.";

  const emergencyName = clean(get("emergencyName"), MAX.name);
  if (emergencyName.length < 2) errors.emergencyName = "Who should we call in an emergency?";
  const emergencyPhone = clean(get("emergencyPhone"), MAX.phone);
  if (!phoneOk(emergencyPhone)) errors.emergencyPhone = "Write their phone number.";

  const bookingRef = clean(get("bookingRef"), MAX.ref);
  const departureDate = clean(get("departureDate"), 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(departureDate)) errors.departureDate = "Pick your departure date.";

  const conditions = {};
  for (const c of CONDITIONS) {
    const answer = get(`c_${c.id}`);
    if (answer !== "yes" && answer !== "no") errors[`c_${c.id}`] = "Answer yes or no.";
    else conditions[c.id] = answer === "yes";
  }
  const details = clean(get("details"), MAX.details);
  if (Object.values(conditions).some(Boolean) && details.length < 3) {
    errors.details = "You answered yes above: tell us a little about it and any medicine you carry.";
  }

  const guardianName = clean(get("guardianName"), MAX.name);
  if (Number.isInteger(age) && age < 18 && guardianName.length < 2) {
    errors.guardianName = "A parent or guardian signs for travellers under 18.";
  }

  const confirmed = {};
  for (const c of CONFIRMATIONS) {
    confirmed[c.id] = get(`k_${c.id}`) === "on";
    if (!confirmed[c.id]) errors[`k_${c.id}`] = "Please confirm this to sign.";
  }

  const signature = clean(get("signature"), MAX.signature);
  const signer = age < 18 ? guardianName : name;
  if (signature.length < 2) errors.signature = "Type your full name to sign.";
  else if (signer && !sameName(signature, signer)) {
    errors.signature = age < 18 ? "Type the guardian's name exactly as written above." : "Type your name exactly as written above.";
  }

  if (Object.keys(errors).length) return { errors };
  return {
    value: {
      name,
      age,
      phone,
      email: email || null,
      emergencyName,
      emergencyPhone,
      bookingRef: bookingRef || null,
      departureDate,
      conditions,
      details: details || null,
      guardianName: age < 18 ? guardianName : null,
      confirmed,
      signature,
    },
  };
}
