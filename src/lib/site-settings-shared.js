// Site settings edited in admin: business details, social handles, SEO and
// tracking IDs, reels, the bookings ticker and the "Recognised by" logos.
// Browser-safe: no database here. Anything left empty falls back to the
// coded values in lib/site.js, and a fact nobody has supplied stays empty
// rather than invented.

import { ADDRESS, CONTACT, HOURS, REGISTRATION, SOCIAL, VIDEOS } from "@/lib/site";

export const SOCIAL_NETWORKS = [
  { key: "instagram", label: "Instagram", host: /(^|\.)instagram\.com$/ },
  { key: "youtube", label: "YouTube", host: /(^|\.)(youtube\.com|youtu\.be)$/ },
  { key: "facebook", label: "Facebook", host: /(^|\.)(facebook\.com|fb\.com)$/ },
  { key: "linkedin", label: "LinkedIn", host: /(^|\.)linkedin\.com$/ },
  { key: "x", label: "X", host: /(^|\.)(x\.com|twitter\.com)$/ },
  { key: "threads", label: "Threads", host: /(^|\.)threads\.(net|com)$/ },
];

/** The ticker never shows until there are this many real bookings in the window. */
export const TICKER_DEFAULTS = { on: false, minBookings: 5, windowDays: 14, showFirstNames: false };

/** Light nudges: never full-screen, once per visit, both off until switched on. */
export const NUDGE_DEFAULTS = {
  exit: { on: false, line: "Wait, your squad trip is 2 taps away", code: "" },
  seats: { on: false, maxSeats: 6 },
};

export const GOOGLE_ADS_API_VERSION = "v26";

export const DEFAULT_SITE_SETTINGS = {
  business: {
    phone: CONTACT.phone ?? "",
    phone2: CONTACT.phone2 ?? "",
    whatsapp: CONTACT.whatsapp ?? "",
    email: CONTACT.email ?? "",
    corporateEmail: CONTACT.corporateEmail ?? "",
    street: ADDRESS.street ?? "",
    locality: ADDRESS.locality ?? "",
    region: ADDRESS.region ?? "",
    postalCode: ADDRESS.postalCode ?? "",
    cin: REGISTRATION.cin ?? "",
    gstin: REGISTRATION.gstin ?? "",
    hours: HOURS,
  },
  social: Object.fromEntries(SOCIAL_NETWORKS.map((n) => [n.key, SOCIAL[n.key] ?? ""])),
  seo: {
    defaultDescription: "",
    googleVerification: "",
    bingVerification: "",
    gtmId: "",
    ga4Id: "",
    metaPixelId: "",
    clarityId: "",
    // Google Ads offline conversions (uploaded from the server for leads that
    // were checked and bookings that were paid). Off until all are set.
    googleAdsCustomerId: "",
    googleAdsLoginCustomerId: "",
    googleAdsLeadActionId: "",
    googleAdsPurchaseActionId: "",
    // Google retires each API version about a year after release; v26 came
    // out in October 2026. Change it here when Google asks, no code change.
    googleAdsApiVersion: GOOGLE_ADS_API_VERSION,
  },
  reels: VIDEOS.map((v) => ({ url: v.url, title: v.title ?? "", trip: v.trip ?? "" })),
  ticker: { ...TICKER_DEFAULTS },
  nudges: structuredClone(NUDGE_DEFAULTS),
  logos: [],
};

const str = (v, max = 200) => String(v ?? "").trim().slice(0, max);

function httpsUrl(value, hostRule) {
  const raw = str(value, 300);
  if (!raw) return "";
  try {
    const u = new URL(raw);
    if (u.protocol !== "https:") return null;
    if (hostRule && !hostRule.test(u.hostname.toLowerCase())) return null;
    return u.toString();
  } catch {
    return null;
  }
}

function digits(value, min, max) {
  const d = String(value ?? "").replace(/\D/g, "");
  if (!d) return "";
  return d.length >= min && d.length <= max ? d : null;
}

function int(value, min, max, fallback) {
  const n = Number.parseInt(value, 10);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

/**
 * Check what admin sent. Returns { settings } or { error } naming the first
 * field that is wrong, so the form can say exactly what to fix.
 */
export function cleanSiteSettings(input = {}) {
  const b = input.business ?? {};
  const whatsapp = digits(b.whatsapp, 10, 15);
  if (whatsapp === null) return { error: "WhatsApp number: digits with country code, e.g. 917373734778." };
  const email = str(b.email, 120);
  const corporateEmail = str(b.corporateEmail, 120);
  for (const [label, value] of [["Email", email], ["Corporate email", corporateEmail]]) {
    if (value && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) return { error: `${label} doesn't look like an email address.` };
  }
  const postalCode = str(b.postalCode, 6);
  if (postalCode && !/^\d{6}$/.test(postalCode)) return { error: "PIN code is six digits." };
  const gstin = str(b.gstin, 15).toUpperCase();
  if (gstin && !/^\d{2}[A-Z]{5}\d{4}[A-Z][A-Z\d]Z[A-Z\d]$/.test(gstin)) return { error: "That GSTIN doesn't look right (15 characters)." };
  const cin = str(b.cin, 21).toUpperCase();
  if (cin && !/^[LU]\d{5}[A-Z]{2}\d{4}[A-Z]{3}\d{6}$/.test(cin)) return { error: "That CIN doesn't look right (21 characters)." };

  const social = {};
  for (const net of SOCIAL_NETWORKS) {
    const url = httpsUrl(input.social?.[net.key], net.host);
    if (url === null) return { error: `${net.label}: paste the full https link to the profile.` };
    social[net.key] = url;
  }

  const s = input.seo ?? {};
  const ga4Id = str(s.ga4Id, 20).toUpperCase();
  if (ga4Id && !/^G-[A-Z0-9]{4,14}$/.test(ga4Id)) return { error: "Google Analytics ID starts with G-, e.g. G-AB12CD34EF." };
  const gtmId = str(s.gtmId, 20).toUpperCase();
  if (gtmId && !/^GTM-[A-Z0-9]{4,12}$/.test(gtmId)) return { error: "Tag Manager ID starts with GTM-, e.g. GTM-AB12CD3." };
  const clarityId = str(s.clarityId, 20).toLowerCase();
  if (clarityId && !/^[a-z0-9]{6,14}$/.test(clarityId)) return { error: "Clarity project ID is letters and numbers, e.g. k3x9abcd1e." };
  const metaPixelId = str(s.metaPixelId, 20);
  if (metaPixelId && !/^\d{8,20}$/.test(metaPixelId)) return { error: "Meta Pixel ID is a number." };
  const adsId = (v) => str(v, 20).replace(/[\s-]/g, "");
  const googleAdsCustomerId = adsId(s.googleAdsCustomerId);
  const googleAdsLoginCustomerId = adsId(s.googleAdsLoginCustomerId);
  for (const [value, label] of [[googleAdsCustomerId, "Google Ads customer ID"], [googleAdsLoginCustomerId, "Google Ads manager ID"]]) {
    if (value && !/^\d{10}$/.test(value)) return { error: `${label} is 10 digits, e.g. 123-456-7890.` };
  }
  const googleAdsLeadActionId = str(s.googleAdsLeadActionId, 20);
  const googleAdsPurchaseActionId = str(s.googleAdsPurchaseActionId, 20);
  for (const value of [googleAdsLeadActionId, googleAdsPurchaseActionId]) {
    if (value && !/^\d{5,15}$/.test(value)) return { error: "A Google Ads conversion action ID is a number (ctId in the action's address)." };
  }
  const googleAdsApiVersion = str(s.googleAdsApiVersion, 5).toLowerCase() || GOOGLE_ADS_API_VERSION;
  if (!/^v\d{2,3}$/.test(googleAdsApiVersion)) return { error: "Google Ads API version looks like v26." };
  // People paste the whole <meta> tag; keep only its content value.
  const token = (v) => {
    const raw = str(v, 300);
    const m = raw.match(/content=["']([^"']+)["']/);
    const value = (m ? m[1] : raw).trim();
    return /^[\w-]{0,100}$/.test(value) ? value : null;
  };
  const googleVerification = token(s.googleVerification);
  const bingVerification = token(s.bingVerification);
  if (googleVerification === null || bingVerification === null) return { error: "Verification code: paste the code (or the whole meta tag) from Search Console or Bing." };

  const reels = [];
  for (const r of Array.isArray(input.reels) ? input.reels.slice(0, 24) : []) {
    const url = httpsUrl(r?.url, /(^|\.)(instagram\.com|youtube\.com|youtu\.be)$/);
    if (url === null) return { error: "Reels: paste Instagram reel or YouTube links only." };
    if (url) reels.push({ url, title: str(r.title, 80), trip: str(r.trip, 100) });
  }

  const t = input.ticker ?? {};
  const ticker = {
    on: Boolean(t.on),
    minBookings: int(t.minBookings, 1, 500, TICKER_DEFAULTS.minBookings),
    windowDays: int(t.windowDays, 1, 90, TICKER_DEFAULTS.windowDays),
    showFirstNames: Boolean(t.showFirstNames),
  };

  const n = input.nudges ?? {};
  const code = str(n.exit?.code, 24).toUpperCase();
  if (code && !/^[A-Z0-9-]{3,24}$/.test(code)) return { error: "Exit nudge offer code: letters and numbers only." };
  const nudges = {
    exit: { on: Boolean(n.exit?.on), line: str(n.exit?.line, 80) || NUDGE_DEFAULTS.exit.line, code },
    seats: { on: Boolean(n.seats?.on), maxSeats: int(n.seats?.maxSeats, 1, 20, NUDGE_DEFAULTS.seats.maxSeats) },
  };

  const logos = [];
  for (const l of Array.isArray(input.logos) ? input.logos.slice(0, 20) : []) {
    const name = str(l?.name, 80);
    if (!name) continue;
    const image = str(l.image, 500);
    if (image && !/^(https:\/\/|\/)/.test(image)) return { error: `${name}: the logo must be an uploaded image or an https link.` };
    const link = httpsUrl(l.link);
    if (link === null) return { error: `${name}: the proof link must start with https.` };
    const proof = str(l.proof, 200);
    const on = Boolean(l.on);
    if (on && (!image || !proof)) return { error: `${name}: add the logo image and what proves it (certificate or agreement) before showing it.` };
    logos.push({ name, image, proof, link, on });
  }

  return {
    settings: {
      business: {
        phone: str(b.phone, 30),
        phone2: str(b.phone2, 30),
        whatsapp,
        email,
        corporateEmail,
        street: str(b.street, 120),
        locality: str(b.locality, 80),
        region: str(b.region, 80),
        postalCode,
        cin,
        gstin,
        hours: str(b.hours, 120),
      },
      social,
      seo: { defaultDescription: str(s.defaultDescription, 170), googleVerification, bingVerification, gtmId, ga4Id, metaPixelId, clarityId, googleAdsCustomerId, googleAdsLoginCustomerId, googleAdsLeadActionId, googleAdsPurchaseActionId, googleAdsApiVersion },
      reels,
      ticker,
      nudges,
      logos,
    },
  };
}

// Values the code shipped with before 17 Dec 2026. A save that still holds one
// of these was never a choice, so the current default wins over it.
const OLD_BUSINESS_DEFAULTS = {
  street: ["Kalkaji"],
};

const last10 = (v) => String(v ?? "").replace(/\D/g, "").slice(-10);

/**
 * A private mobile that stood in for the main line until 25 Dec 2026. A save
 * in admin may still hold it, so it is skipped when read, whatever way it is
 * written. Kept as a fingerprint: the number itself stays out of the code.
 */
export function isRetiredNumber(value) {
  let h = 2166136261;
  for (const c of last10(value)) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return h >>> 0 === RETIRED;
}
const RETIRED = 799188725;

function mergeBusiness(d, saved = {}) {
  const out = { ...d };
  for (const [k, v] of Object.entries(saved ?? {})) {
    if (v === "" || v == null) continue;
    if (OLD_BUSINESS_DEFAULTS[k]?.includes(v)) continue;
    if (/^(phone2?|whatsapp)$/.test(k) && isRetiredNumber(v)) continue;
    out[k] = v;
  }
  // The second line used to be today's first one.
  if (last10(out.phone2) === last10(out.phone)) out.phone2 = [d.phone2, d.phone].find((n) => last10(n) !== last10(out.phone)) ?? "";
  // An old save that kept the Kalkaji street also kept its blank PIN.
  if (out.street === d.street) {
    out.locality = d.locality;
    out.region = d.region;
    out.postalCode = d.postalCode;
  }
  return out;
}

/** Saved settings over the coded defaults, section by section. */
export function mergeSiteSettings(saved) {
  const d = DEFAULT_SITE_SETTINGS;
  if (!saved) return structuredClone(d);
  return {
    business: mergeBusiness(d.business, saved.business),
    // A blank saved field falls back to the checked default profile, so an
    // older settings save (all fields blank) can't hide the brand's accounts.
    social: Object.fromEntries(Object.keys(d.social).map((k) => [k, saved.social?.[k] || d.social[k]])),
    seo: { ...d.seo, ...(saved.seo ?? {}) },
    reels: Array.isArray(saved.reels) ? saved.reels : d.reels,
    ticker: { ...d.ticker, ...(saved.ticker ?? {}) },
    nudges: {
      exit: { ...d.nudges.exit, ...(saved.nudges?.exit ?? {}) },
      seats: { ...d.nudges.seats, ...(saved.nudges?.seats ?? {}) },
    },
    logos: Array.isArray(saved.logos) ? saved.logos : [],
  };
}

/** Phone in its three jobs: reading, dialling and a wa.me link. */
export function contactFrom(settings) {
  const b = settings.business;
  const toDial = (n) => (n ? `+${String(n).replace(/\D/g, "")}`.replace(/^\+(?=\d{10}$)/, "+91") : "");
  const dial = toDial(b.phone);
  return {
    phone: b.phone || null,
    phoneHref: dial || null,
    phone2: b.phone2 && b.phone2 !== b.phone ? b.phone2 : null,
    phone2Href: b.phone2 && b.phone2 !== b.phone ? toDial(b.phone2) : null,
    whatsapp: b.whatsapp || null,
    email: b.email || null,
    corporateEmail: b.corporateEmail || null,
  };
}

export function addressLines(settings) {
  const b = settings.business;
  const lines = [b.street, b.locality, [b.region, b.postalCode].filter(Boolean).join(" ")].filter(Boolean);
  return lines.length ? lines : null;
}

/** The social profiles that are set, in a fixed order. */
export function socialLinks(settings) {
  return SOCIAL_NETWORKS.filter((n) => settings.social?.[n.key]).map((n) => ({ ...n, url: settings.social[n.key] }));
}
