import { CONTACT, ORG_LEGAL_NAME, SITE_URL } from "@/lib/site";

/**
 * Branded YaadiGo email.
 *
 * Before Dec 21 every customer email was one line of plain text. Now each
 * notification gets a short email written for its moment: logo, a heading,
 * a friendly line, the details that matter, one button and a footer with the
 * phone and WhatsApp number.
 *
 * Built as an old-school table layout with inline styles, because Gmail,
 * Outlook and phone mail apps drop <style> blocks and modern CSS. The logo is
 * a PNG served from the site (Gmail does not show SVG). Every email also has a
 * plain-text version, which is what WhatsApp and text-only mail apps show.
 */

const C = {
  accent: "#0b6b25",
  accentDeep: "#00390a",
  accentSoft: "#e3f3e6",
  sun: "#ffb21f",
  paper: "#f7f5ef",
  text: "#13221a",
  muted: "#4d5a51",
  faint: "#677169",
  line: "#e6e3da",
};

const LOGO = `${SITE_URL}/brand/yaadigo-logo.png`;
const WHATSAPP = `https://wa.me/${CONTACT.whatsapp}`;

const URL_RE = /(https?:\/\/[^\s)]+|\/(?:q|trip)\/[A-Za-z0-9_-]+)/g;

function absolute(url) {
  if (!url) return null;
  return url.startsWith("/") ? `${SITE_URL}${url}` : url;
}

function firstUrl(text) {
  const match = String(text ?? "").match(URL_RE);
  return match ? absolute(match[0]) : null;
}

/** The message without its links: links go on the button, not in the prose. */
function withoutLinks(text) {
  return String(text ?? "")
    .replace(/\s*(?:View it here|Your ticket|Pay by UPI, card or net banking):?\s*(https?:\/\/\S+|\/(?:q|trip)\/\S+)/gi, "")
    .replace(URL_RE, "")
    .replace(/\s+([.,])/g, "$1")
    .replace(/\s{2,}/g, " ")
    .trim();
}

function firstName(name) {
  const first = String(name ?? "").trim().split(/\s+/)[0];
  return first ? first.charAt(0).toUpperCase() + first.slice(1) : null;
}

function methodName(method) {
  const names = { upi: "UPI", card: "Card", netbanking: "Net banking", bank: "Bank transfer", cash: "Cash", razorpay: "Online (Razorpay)", link: "Payment link", qr: "UPI QR" };
  return names[String(method ?? "").toLowerCase()] ?? (method || null);
}

function inr(amount) {
  const n = Number(amount);
  return Number.isFinite(n) && n > 0 ? `₹${n.toLocaleString("en-IN")}` : null;
}

/**
 * What each customer email says. `lead` is the one friendly line under the
 * heading; the event's own message (with the facts) follows it.
 */
const COPY = {
  "lead.created": {
    subject: () => "We've got your trip enquiry",
    heading: () => "Your enquiry is with us",
    lead: () => "Thanks for reaching out. A YaadiGo travel expert will call or WhatsApp you shortly with trip options that fit.",
    skipMessage: true,
    rows: (p) => [["Your enquiry", p.summary]],
    button: () => ({ label: "Chat with us on WhatsApp", url: WHATSAPP }),
  },
  "quotation.sent": {
    subject: (p) => `Your quotation for ${p.title ?? "your trip"} is ready`,
    heading: () => "Your quotation is ready",
    lead: (p) => `We've put together the plan and price for ${p.title ?? "your trip"}. Have a look, and tell us anything you'd like changed.`,
    rows: (p, e) => [["Trip", p.title], ["Total", inr(e.amount)]],
    button: (p) => ({ label: "View your quotation", url: absolute(p.url) ?? firstUrl(p.customerMessage) }),
  },
  "quotation.reminder": {
    subject: (p) => `About your ${p.title ?? "trip"} quotation`,
    heading: () => "Still thinking it over?",
    lead: () => "No rush. If the dates, hotels or price need a change, just reply and we'll rework it for you.",
    rows: (p, e) => [["Trip", p.title], ["Total", inr(e.amount)]],
    button: (p) => (p.url ? { label: "See your quotation again", url: absolute(p.url) } : { label: "Chat with us on WhatsApp", url: WHATSAPP }),
  },
  "booking.created": {
    subject: (p) => `Booking ${p.reference ?? ""} registered`.replace(/\s+/g, " ").trim(),
    heading: () => "Your booking is registered",
    lead: () => "Great choice. Here's what happens next.",
    rows: (p) => [["Booking", p.reference], ["Trip", p.summary]],
    button: (p) => (p.url ? { label: "Open your quotation to pay", url: absolute(p.url) } : { label: "Chat with us on WhatsApp", url: WHATSAPP }),
  },
  "booking.confirmed": {
    subject: (p) => `You're going! Booking ${p.reference ?? ""} confirmed`.replace(/\s+/g, " ").trim(),
    heading: () => "You're going!",
    lead: () => "Your seats are booked. Keep this email, your ticket is one tap away.",
    rows: (p) => [["Booking", p.reference], ["Trip", p.summary]],
    button: (p) => ({ label: "Open your ticket", url: absolute(p.url) ?? firstUrl(p.customerMessage) ?? WHATSAPP }),
  },
  "payment.link.sent": {
    subject: (p) => `Your payment link for ${p.title ?? "your trip"}`,
    heading: () => "Your secure payment link",
    lead: () => "Pay by UPI, card or net banking. The link opens Razorpay's secure page.",
    rows: (p, e) => [["Trip", p.title], ["Amount", inr(e.amount) ?? (String(p.summary ?? "").match(/₹[\d,]+/) || [])[0]]],
    button: (p) => ({ label: "Pay securely", url: absolute(p.url) ?? firstUrl(p.customerMessage) }),
  },
  "payment.failed": {
    subject: () => "Your payment didn't go through",
    heading: () => "That payment didn't go through",
    lead: () => "No money has been taken for this attempt. You can try again, or message us and we'll help.",
    rows: (p, e) => [["Booking", p.reference], ["Amount", inr(e.amount)]],
    button: (p) => (p.url ? { label: "Try again", url: absolute(p.url) } : { label: "Chat with us on WhatsApp", url: WHATSAPP }),
  },
  "payment.received": {
    subject: (p, e) =>
      p.kind === "refund"
        ? `Your refund of ${inr(Math.abs(e.amount)) ?? "your payment"} is on its way`
        : `Payment received${p.bookingReference ? ` for ${p.bookingReference}` : ""}, thank you`,
    heading: (p) => (p.kind === "refund" ? "Your refund is on its way" : "Payment received, thank you"),
    lead: (p) =>
      p.kind === "refund"
        ? "We've processed your refund. Banks usually take 5 to 7 working days to show it."
        : p.toConfirm
          ? `Here's your receipt. ${inr(p.toConfirm)} more confirms your booking.`
          : p.confirmedNow
            ? "Your booking is confirmed. Here's your receipt."
        : Number(p.outstanding) > 0
          ? "Here's your receipt. Keep it for your records."
          : "Here's your receipt. Your booking is now paid in full.",
    skipMessage: true,
    rows: (p, e) => [
      [p.kind === "refund" ? "Refunded" : "Received", inr(Math.abs(e.amount))],
      ["Booking", p.bookingReference],
      ["Trip", p.tripTitle],
      ["Paid by", p.kind === "refund" ? null : methodName(p.method)],
      ["Payment ref", p.reference],
      [
        "Balance",
        p.kind === "refund" ? null : Number(p.outstanding) > 0 ? inr(p.outstanding) : "Paid in full",
      ],
      ["Next payment", p.kind !== "refund" && p.nextDue ? `${inr(p.nextDue.amount)}, ${p.nextDue.words}` : null],
    ],
    button: (p) =>
      p.kind !== "refund" && p.url && Number(p.outstanding) > 0
        ? { label: p.toConfirm ? "Pay the rest of the advance" : "See your trip and payments", url: absolute(p.url) }
        : { label: "Questions? WhatsApp us", url: WHATSAPP },
  },
  "trip.upcoming": {
    subject: () => "Your trip is almost here",
    heading: () => "Your trip is almost here",
    lead: () => "Time to pack. Here are the details for the days ahead.",
    rows: (p) => [["Booking", p.reference]],
    button: () => ({ label: "Questions? WhatsApp us", url: WHATSAPP }),
  },
  "trip.review_ask": {
    subject: () => "How was your trip?",
    heading: () => "How was your trip?",
    lead: () => "We'd love to hear how it went.",
    rows: (p) => [["Booking", p.reference]],
    button: () => ({ label: "Share it on WhatsApp", url: WHATSAPP }),
  },
};

/**
 * The structured email for a customer notification, or null for events that
 * have no customer copy (the caller then sends the plain message).
 */
export function customerEmailFor(event, fallbackSubject) {
  const p = event?.payload ?? {};
  const copy = COPY[event?.type];
  const message = withoutLinks(p.customerMessage);
  if (!copy) {
    if (!message) return null;
    return {
      subject: fallbackSubject ?? "An update from YaadiGo",
      heading: fallbackSubject ?? "An update from YaadiGo",
      greeting: firstName(p.customerName) ? `Hi ${firstName(p.customerName)},` : "Hi there,",
      paragraphs: [message],
      rows: [],
      button: { label: "Chat with us on WhatsApp", url: WHATSAPP },
    };
  }
  const button = copy.button(p, event);
  return {
    subject: copy.subject(p, event),
    heading: copy.heading(p, event),
    greeting: firstName(p.customerName) ? `Hi ${firstName(p.customerName)},` : "Hi there,",
    paragraphs: [copy.lead(p, event), copy.skipMessage ? null : message].filter(Boolean),
    rows: copy.rows(p, event).filter(([, v]) => v != null && String(v).trim() !== ""),
    button: button?.url ? button : { label: "Chat with us on WhatsApp", url: WHATSAPP },
  };
}

/** A team alert in the same look: heading, the facts, and a link to the admin. */
export function teamEmailFor({ title, text, href }) {
  return {
    subject: title,
    heading: title,
    greeting: null,
    paragraphs: String(text ?? "").split(/\n+/).map((l) => l.trim()).filter(Boolean),
    rows: [],
    button: href ? { label: "Open in admin", url: absolute(href) } : null,
    team: true,
  };
}

function esc(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/** Plain-text version of the same email. */
export function renderEmailText(d) {
  const lines = [];
  if (d.greeting) lines.push(d.greeting, "");
  lines.push(d.heading, "");
  for (const para of d.paragraphs) lines.push(para, "");
  for (const [label, value] of d.rows) lines.push(`${label}: ${value}`);
  if (d.rows.length) lines.push("");
  if (d.button) lines.push(`${d.button.label}: ${d.button.url}`, "");
  if (!d.team) {
    lines.push(
      "Team YaadiGo",
      `Call ${CONTACT.phone2} · WhatsApp ${CONTACT.phone}`,
      SITE_URL.replace("https://", ""),
    );
  }
  return lines.join("\n").replace(/\n{3,}/g, "\n\n").trim();
}

export function renderEmailHtml(d) {
  const font = "font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;";
  const rows = d.rows
    .map(
      ([label, value], i) => `
          <tr>
            <td style="${font}padding:12px 16px;font-size:13px;color:${C.faint};width:34%;vertical-align:top;${i ? `border-top:1px solid ${C.line};` : ""}">${esc(label)}</td>
            <td style="${font}padding:12px 16px;font-size:15px;color:${C.text};font-weight:600;vertical-align:top;${i ? `border-top:1px solid ${C.line};` : ""}">${esc(value)}</td>
          </tr>`,
    )
    .join("");

  const details = d.rows.length
    ? `
      <tr><td style="padding:4px 28px 8px;">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${C.accentSoft};border-radius:14px;">${rows}
        </table>
      </td></tr>`
    : "";

  const button = d.button
    ? `
      <tr><td style="padding:20px 28px 8px;">
        <table role="presentation" cellpadding="0" cellspacing="0"><tr>
          <td style="background:${C.accent};border-radius:999px;">
            <a href="${esc(d.button.url)}" style="${font}display:inline-block;padding:14px 28px;font-size:15px;font-weight:700;color:#ffffff;text-decoration:none;border-radius:999px;">${esc(d.button.label)} &rarr;</a>
          </td>
        </tr></table>
      </td></tr>`
    : "";

  const footer = d.team
    ? `<p style="${font}margin:0;font-size:12px;color:${C.faint};">YaadiGo team alert</p>`
    : `<p style="${font}margin:0 0 6px;font-size:14px;color:${C.text};font-weight:600;">Team YaadiGo</p>
          <p style="${font}margin:0 0 6px;font-size:13px;color:${C.muted};">
            Call <a href="tel:${esc(CONTACT.phone2Href)}" style="color:${C.accent};text-decoration:none;">${esc(CONTACT.phone2)}</a>
            &nbsp;·&nbsp; WhatsApp <a href="${WHATSAPP}" style="color:${C.accent};text-decoration:none;">${esc(CONTACT.phone)}</a>
          </p>
          <p style="${font}margin:0 0 14px;font-size:13px;color:${C.muted};">Reply to this email any time, it reaches a real person.</p>
          <p style="${font}margin:0;font-size:11px;color:${C.faint};">${esc(ORG_LEGAL_NAME)} · <a href="${SITE_URL}" style="color:${C.faint};">yaadigo.com</a></p>`;

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light">
<title>${esc(d.subject)}</title>
</head>
<body style="margin:0;padding:0;background:${C.paper};">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;">${esc(d.paragraphs[0] ?? "")}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${C.paper};">
  <tr><td align="center" style="padding:24px 12px;">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border-radius:20px;overflow:hidden;border:1px solid ${C.line};">
      <tr><td style="padding:22px 28px 16px;border-bottom:4px solid ${C.sun};">
        <a href="${SITE_URL}"><img src="${LOGO}" width="110" alt="YaadiGo" style="display:block;border:0;width:110px;height:auto;"></a>
      </td></tr>
      <tr><td style="padding:26px 28px 6px;">
        ${d.greeting ? `<p style="${font}margin:0 0 8px;font-size:15px;color:${C.muted};">${esc(d.greeting)}</p>` : ""}
        <h1 style="${font}margin:0 0 12px;font-size:26px;line-height:1.2;color:${C.accentDeep};font-weight:800;">${esc(d.heading)}</h1>
        ${d.paragraphs.map((t) => `<p style="${font}margin:0 0 12px;font-size:15px;line-height:1.6;color:${C.text};">${esc(t)}</p>`).join("\n        ")}
      </td></tr>${details}${button}
      <tr><td style="padding:24px 28px 26px;">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td style="border-top:1px solid ${C.line};padding-top:18px;">
          ${footer}
        </td></tr></table>
      </td></tr>
    </table>
  </td></tr>
</table>
</body>
</html>`;
}
