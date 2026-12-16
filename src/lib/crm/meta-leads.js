import crypto from "node:crypto";

/**
 * Meta (Facebook and Instagram) lead ads into the same lead inbox as the
 * website. Meta calls /api/leads/meta with a lead id; the route checks the
 * call really came from Meta, reads the form answers with the page token and
 * hands them to captureLead with source "meta-ads", where duplicates merge
 * like any other enquiry.
 *
 * Settings (all three are needed before anything comes in, none are in the
 * code): META_APP_SECRET, META_LEADS_VERIFY_TOKEN, META_PAGE_TOKEN.
 */

/** True when the X-Hub-Signature-256 header matches the raw body. */
export function metaSignatureOk(rawBody, header, secret) {
  if (!secret || !header || !String(header).startsWith("sha256=")) return false;
  const expected = crypto.createHmac("sha256", secret).update(rawBody).digest("hex");
  const given = String(header).slice(7);
  if (given.length !== expected.length) return false;
  return crypto.timingSafeEqual(Buffer.from(given, "hex"), Buffer.from(expected, "hex"));
}

/** The lead ids in one webhook call. */
export function leadgenIds(payload) {
  const ids = [];
  for (const entry of payload?.entry ?? []) {
    for (const change of entry?.changes ?? []) {
      if (change?.field === "leadgen" && change?.value?.leadgen_id) {
        ids.push({ leadgenId: String(change.value.leadgen_id), formId: change.value.form_id ?? null, adId: change.value.ad_id ?? null });
      }
    }
  }
  return ids;
}

const key = (name) => String(name ?? "").toLowerCase().replace(/[^a-z]+/g, "_");

/**
 * A lead form's answers as an enquiry. Meta's standard fields map by name;
 * a custom question maps by what it asks about (where, when, how many,
 * budget) and anything else is kept in the message.
 */
export function enquiryFromMetaLead(lead, { formName = null } = {}) {
  const answers = {};
  const extra = [];
  for (const field of lead?.field_data ?? []) {
    const k = key(field?.name);
    const value = String((field?.values ?? [])[0] ?? "").trim();
    if (!value) continue;
    answers[k] = value;
  }
  const pick = (test) => {
    const found = Object.keys(answers).find(test);
    if (!found) return null;
    const value = answers[found];
    delete answers[found];
    return value;
  };

  const name =
    pick((k) => k === "full_name") ??
    ([pick((k) => k === "first_name"), pick((k) => k === "last_name")].filter(Boolean).join(" ") || null);
  const phone = pick((k) => k === "phone_number" || k === "phone");
  const email = pick((k) => k === "email");
  const destination = pick((k) => /destination|where|place|trip_to/.test(k));
  const dates = pick((k) => /month|when|date|travel_time/.test(k));
  const people = pick((k) => /people|traveller|traveler|group|pax|persons/.test(k));
  const budget = pick((k) => /budget/.test(k));
  const city = pick((k) => k === "city");

  if (budget) extra.push(`Budget: ${budget}`);
  if (city) extra.push(`From: ${city}`);
  for (const [k, v] of Object.entries(answers)) extra.push(`${k.replace(/_/g, " ").trim()}: ${v}`);
  if (formName) extra.push(`Meta form: ${formName}`);

  const size = Number.parseInt(String(people ?? ""), 10);
  return {
    name: (name || "Meta lead").slice(0, 120),
    phone: phone ? phone.slice(0, 30) : null,
    email: email ? email.slice(0, 160) : null,
    destination: destination ? destination.slice(0, 120) : null,
    dates: dates ? dates.slice(0, 120) : null,
    groupSize: Number.isInteger(size) && size > 0 && size <= 500 ? size : null,
    message: extra.join("\n").slice(0, 2000) || null,
    source: "meta-ads",
  };
}

/** Reads one lead's answers from Meta. Only called with a page token set. */
export async function fetchMetaLead(leadgenId, token, fetchImpl = fetch) {
  const url = new URL(`https://graph.facebook.com/v21.0/${encodeURIComponent(leadgenId)}`);
  url.searchParams.set("fields", "field_data,created_time,form_id,ad_id");
  const res = await fetchImpl(url, { headers: { authorization: `Bearer ${token}` } });
  if (!res.ok) throw new Error(`Meta lead ${leadgenId}: ${res.status}`);
  return res.json();
}
