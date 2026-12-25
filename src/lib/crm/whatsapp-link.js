/**
 * A wa.me link that opens WhatsApp with the message typed in, on the
 * customer's chat when we know their number.
 *
 * Indian numbers are stored every which way (98xxxxxxxx, 098…, +91 98…,
 * 91-98…). wa.me wants country code + number, digits only. A number we
 * can't read opens WhatsApp's own contact picker instead of a wrong chat.
 */
export function whatsappNumber(phone) {
  let digits = String(phone ?? "").replace(/\D/g, "");
  if (digits.startsWith("00")) digits = digits.slice(2);
  if (digits.length === 11 && digits.startsWith("0")) digits = digits.slice(1);
  if (digits.length === 10 && /^[6-9]/.test(digits)) return `91${digits}`;
  if (digits.length >= 11 && digits.length <= 15 && !digits.startsWith("0")) return digits;
  return null;
}

export function whatsappLink(phone, text) {
  const number = whatsappNumber(phone);
  const query = `text=${encodeURIComponent(text)}`;
  return number ? `https://wa.me/${number}?${query}` : `https://wa.me/?${query}`;
}

export function quotationMessage({ name, title, total, travellers, link, version = 1 }) {
  const first = String(name ?? "").trim().split(/\s+/)[0];
  const amount = Number(total || 0).toLocaleString("en-IN");
  return [
    first ? `Hi ${first},` : "Hi,",
    `your ${version > 1 ? "updated YaadiGo quotation" : "YaadiGo quotation"} for ${title} is ready: ₹${amount}${travellers ? ` for ${travellers} travellers` : ""}.`,
    `See the day-by-day plan, photos and what's included here: ${link}`,
  ].join("\n");
}
