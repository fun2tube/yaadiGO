// Central place for the site's own identity — swap SITE_URL for the real
// production domain when this deploys.
export const SITE_URL = "https://yaadigo.com";
export const SITE_NAME = "YaadiGo";
export const ORG_LEGAL_NAME = "YaadiGo Networks Pvt Ltd";

// The "For Corporate" landing page. Relative on purpose: corporate.yaadigo.com
// has no DNS yet, so an absolute link went nowhere. src/proxy.js leaves
// /corporate alone on the subdomain too, so this works on both hosts.
export const CORPORATE_URL = "/corporate";

// ---------------------------------------------------------------------------
// Business details.
//
// Anything still `null` here is a real-world fact nobody has supplied yet, so
// it is NOT invented and NOT rendered — the footer, contact page and
// Organization schema all skip null fields rather than printing a placeholder.
// Fill these in and the UI picks them up everywhere at once.
// ---------------------------------------------------------------------------
export const CONTACT = {
  // Known from the Corporate Travel Desk page.
  corporateEmail: "corporate@yaadigo.in",

  // The general enquiry address — the one nominated for notifications and
  // admin.
  email: "info@yaadigo.in",

  // Three formats because three jobs: reading, dialling, and a wa.me deep
  // link (digits only, country code, no +).
  // The only two numbers YaadiGo shows, anywhere (Pankaj, 25 Dec 2026).
  // 73737 34778 is the Meta-verified business number, so it comes first and
  // is the WhatsApp one. Nobody's own mobile belongs on a page, a quotation
  // or an email: src/lib/official-numbers.test.js checks.
  phone: "+91 73737 34778",
  phoneHref: "+917373734778",
  phone2: "+91 73737 34779",
  phone2Href: "+917373734779",
  whatsapp: "917373734778",
};

// Open all week, 10 AM to 10 PM (same as the Google profile). Parsed into
// schema.org opening hours by lib/seo/opening-hours.js.
export const HOURS = "Mon-Sun 10:00-22:00";
export const HOURS_LABEL = "Open every day, 10 AM to 10 PM";

// The registered office. It must match the verified Google Business Profile
// word for word, so the two read as the same business.
export const ADDRESS = {
  street: "104 Padma Palace, 1st Floor, Building No. 86, Nehru Place",
  locality: "New Delhi",
  region: "Delhi",
  postalCode: "110019",
  country: "IN",
};

// Both offices, shown in the footer, on Contact and About, in llms.txt and in
// the Organization schema. The team works from Kalkaji day to day.
export const OFFICES = [
  { label: "Registered office", ...ADDRESS },
  { label: "Operations office", street: "59/8, Kalkaji", locality: "New Delhi", region: "Delhi", postalCode: "110019", country: "IN" },
];

/** One office as display lines. */
export function officeLines(o) {
  return [o.street, o.locality, [o.region, o.postalCode].filter(Boolean).join(" ")].filter(Boolean);
}

// Who started YaadiGo and when (Pankaj, Dec 25, 2026). Shown on Home and About,
// in llms.txt and in the Organization schema. Keep the opening date on the
// Google Business Profile the same.
export const FOUNDER = { name: "Pradeep Sharma", role: "Founder" };
export const FOUNDED = { iso: "2018-12", label: "December 2018" };
/** One plain sentence that says who runs YaadiGo, since when and from where. */
export const WHO_WE_ARE = `${SITE_NAME} is a travel company started by ${FOUNDER.name} in ${FOUNDED.label}. It works from Nehru Place, New Delhi.`;

export const REGISTRATION = {
  // TODO: fill in before launch — these belong on About and in the footer for
  // an Indian Pvt Ltd, and a corporate client's finance team will look for them.
  cin: null,            // Corporate Identity Number
  gstin: null,          // GST registration number
};

export const SOCIAL = {
  // Paste the profile URLs here and they appear in the footer, in the
  // Organization schema as `sameAs`, and anywhere the site links out.
  // Checked 17 Dec 2026: each opens YaadiGo's own account. @yaadigo on
  // YouTube is a 404, so it is not listed (x.com/yaadigo is suspended; the
  // company's X account is @yaadigotravel).
  instagram: "https://www.instagram.com/yaadigo/",
  linkedin: "https://www.linkedin.com/company/yaadigo",
  facebook: "https://www.facebook.com/yaadigo/",
  x: "https://x.com/yaadigotravel",
  youtube: null,
};

/**
 * Video the site shows, by social post URL.
 *
 * Why URLs rather than uploaded files: the trips are already being filmed for
 * Instagram and YouTube, and asking the desk to export and upload a second
 * copy for the website is the step that never happens. Paste the post link and
 * it plays here too — produce once, publish three places, which is exactly
 * what the content plan asks for.
 *
 * `trip` keys a video to a trip slug so it appears on that trip page.
 * Everything with no trip shows on the homepage reel.
 */
export const VIDEOS = [
  // { url: "https://www.instagram.com/reel/XXXX/", title: "Spiti in October", trip: "spiti-valley-circuit" },
  // { url: "https://www.youtube.com/watch?v=XXXX", title: "Ladakh high passes" },
];
// Shown on /privacy and /terms. Bump when the policy text actually changes.
export const LEGAL_LAST_UPDATED = "16 December 2026";

/** Address as an array of display lines, or null if nothing is filled in yet. */
export function formattedAddress() {
  const parts = [
    ADDRESS.street,
    ADDRESS.locality,
    [ADDRESS.region, ADDRESS.postalCode].filter(Boolean).join(" "),
  ].filter(Boolean);
  return parts.length ? parts : null;
}

/** Non-null social profile URLs, for schema.org `sameAs`. */
export function socialProfiles() {
  return Object.values(SOCIAL).filter(Boolean);
}

/**
 * A wa.me deep link with the message pre-typed, or null when no number is
 * configured. Callers fall back to /contact on null.
 */
export function whatsappLink(message) {
  if (!CONTACT.whatsapp) return null;
  const text = message ? `?text=${encodeURIComponent(message)}` : "";
  return `https://wa.me/${CONTACT.whatsapp}${text}`;
}

/** Where a "quick enquiry" button should point, WhatsApp configured or not. */
export function quickEnquiryHref(message) {
  return whatsappLink(message) ?? "/contact#enquire";
}
