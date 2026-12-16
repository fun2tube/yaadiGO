// Site settings edited in admin: business details, social handles, SEO and
// tracking IDs, reels, the bookings ticker and the "Recognised by" logos.
// Browser-safe: no database here. Anything left empty falls back to the
// coded values in lib/site.js, and a fact nobody has supplied stays empty
// rather than invented.

import { ADDRESS, CONTACT, REGISTRATION, SOCIAL, VIDEOS } from "@/lib/site";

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

export const DEFAULT_SITE_SETTINGS = {
  business: {
    phone: CONTACT.phone ?? "",
    whatsapp: CONTACT.whatsapp ?? "",
    email: CONTACT.email ?? "",
    corporateEmail: CONTACT.corporateEmail ?? "",
    street: ADDRESS.street ?? "",
    locality: ADDRESS.locality ?? "",
    region: ADDRESS.region ?? "",
    postalCode: ADDRESS.postalCode ?? "",
    cin: REGISTRATION.cin ?? "",
    gstin: REGISTRATION.gstin ?? "",
    hours: "",
  },
  social: Object.fromEntries(SOCIAL_NETWORKS.map((n) => [n.key, SOCIAL[n.key] ?? ""])),
  seo: {
    defaultDescription: "",
    googleVerification: "",
    bingVerification: "",
    ga4Id: "",
    metaPixelId: "",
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
  const metaPixelId = str(s.metaPixelId, 20);
  if (metaPixelId && !/^\d{8,20}$/.test(metaPixelId)) return { error: "Meta Pixel ID is a number." };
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
      seo: { defaultDescription: str(s.defaultDescription, 170), googleVerification, bingVerification, ga4Id, metaPixelId },
      reels,
      ticker,
      nudges,
      logos,
    },
  };
}

/** Saved settings over the coded defaults, section by section. */
export function mergeSiteSettings(saved) {
  const d = DEFAULT_SITE_SETTINGS;
  if (!saved) return structuredClone(d);
  return {
    business: { ...d.business, ...(saved.business ?? {}) },
    social: { ...d.social, ...(saved.social ?? {}) },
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
  const dial = b.phone ? `+${String(b.phone).replace(/\D/g, "")}`.replace(/^\+(?=\d{10}$)/, "+91") : "";
  return {
    phone: b.phone || null,
    phoneHref: dial || null,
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
