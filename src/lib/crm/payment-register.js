import { inPeriod, resolvePeriod } from "@/lib/crm/periods";

/**
 * Every rupee that moved, and every try that didn't, in one list: payments
 * and refunds from the ledger, failed online payments, and the links and QRs
 * sent. Pure, so the screen and the CSV can never disagree.
 */
export const PAYMENT_VIEWS = [
  { key: "all", label: "Everything" },
  { key: "payment", label: "Received" },
  { key: "refund", label: "Refunds" },
  { key: "failed", label: "Failed" },
  { key: "link", label: "Links and QRs" },
];

/**
 * The dates asked for. A search with no dates looks at every payment ever:
 * somebody looking for a customer's payment should not have to know its month.
 */
export function paymentPeriod({ period, from, to, q } = {}) {
  const key = period || (String(q ?? "").trim() ? "any" : "30d");
  if (key === "any") return { key, label: "Any time", since: new Date(0), until: new Date(8.64e15) };
  return resolvePeriod(key, { from, to, fallback: "30d" });
}

/** YaadiGo's own discount is booked as a payment so the booking adds up; no money came in. */
export const isOffer = (row) => row.method === "YaadiGo offer";

/** Paid, expired or still waiting, for a link or QR kept on a booking. */
export function requestStatus(item, bookingPayments, now) {
  const paid = item.status === "paid" || bookingPayments.some((p) => {
    const note = String(p.note ?? "");
    return (item.url && note.endsWith(item.url)) || (item.id && note.endsWith(`QR ${item.id}`));
  });
  if (paid) return "paid";
  if (["expired", "closed", "cancelled"].includes(item.status)) return "expired";
  if (item.expiresAt && new Date(item.expiresAt).getTime() <= now) return "expired";
  return "waiting";
}

/** Rupees of an online payment that can still go back: what came in, less what was refunded against it. */
export function refundable(payment, payments) {
  if (!payment || payment.amount <= 0 || !/^pay_/.test(String(payment.reference ?? ""))) return 0;
  const back = payments
    .filter((p) => p.bookingId === payment.bookingId && p.amount < 0 && String(p.note ?? "").includes(payment.reference))
    .reduce((sum, p) => sum - p.amount, 0);
  return Math.max(0, Math.round((payment.amount - back) * 100) / 100);
}

export function buildPaymentRegister({ payments, bookings, period, view = "all", query = "", now = Date.now() }) {
  const byId = new Map(bookings.map((b) => [b.id, b]));
  const byBooking = new Map();
  for (const p of payments) byBooking.set(p.bookingId, [...(byBooking.get(p.bookingId) ?? []), p]);

  const who = (b) => ({ bookingId: b.id, bookingReference: b.reference, name: b.name ?? "", phone: b.phone ?? "", trip: b.tripTitle ?? "" });
  const rows = [];

  // Only bookings this person may see were passed in, so a payment on any
  // other booking drops out here.
  for (const p of payments) {
    const b = byId.get(p.bookingId);
    if (!b) continue;
    rows.push({
      id: p.id, type: p.amount < 0 ? "refund" : "payment", at: p.receivedAt, amount: p.amount, method: p.method,
      reference: p.reference ?? "", status: p.amount < 0 ? "refunded" : isOffer(p) ? "discount" : "received",
      by: p.recordedByName ?? (/^(pay|rfnd)_/.test(p.reference ?? "") ? "Razorpay" : ""), detail: "", ...who(b),
    });
  }
  for (const b of bookings) {
    for (const a of b.paymentAttempts ?? []) {
      rows.push({ id: a.paymentId, type: "failed", at: a.at, amount: a.amount ?? 0, method: a.method ?? "", reference: a.paymentId ?? "", status: "failed", by: "Razorpay", detail: a.reason ?? "", ...who(b) });
    }
    for (const [list, word] of [[b.paymentLinks, "Payment link"], [b.paymentQrs, "UPI QR"]]) {
      for (const item of list ?? []) {
        rows.push({ id: item.id, type: "link", at: item.sentAt, amount: item.amount ?? 0, method: word, reference: item.id ?? "", status: requestStatus(item, byBooking.get(b.id) ?? [], now), by: "", detail: "", ...who(b) });
      }
    }
  }

  const q = query.trim().toLowerCase();
  const digits = q.replace(/\D/g, "");
  const found = rows
    .filter((r) => inPeriod(r.at, period))
    .filter((r) => !q || [r.name, r.trip, r.bookingReference, r.reference].some((v) => String(v).toLowerCase().includes(q)) || (digits.length >= 4 && r.phone.replace(/\D/g, "").includes(digits)))
    .sort((a, b) => String(b.at ?? "").localeCompare(String(a.at ?? "")));

  const sum = (list) => Math.round(list.reduce((s, r) => s + r.amount, 0) * 100) / 100;
  const received = found.filter((r) => r.type === "payment" && r.status !== "discount");
  const refunds = found.filter((r) => r.type === "refund");
  const waiting = found.filter((r) => r.type === "link" && r.status === "waiting");
  const failed = found.filter((r) => r.type === "failed");
  return {
    rows: view === "all" ? found : found.filter((r) => r.type === view),
    totals: {
      received: sum(received), receivedCount: received.length,
      refunded: -sum(refunds), refundedCount: refunds.length,
      net: Math.round((sum(received) + sum(refunds)) * 100) / 100,
      waiting: sum(waiting), waitingCount: waiting.length,
      failedCount: failed.length,
    },
  };
}

const TYPE_WORDS = { payment: "Payment", refund: "Refund", failed: "Failed payment", link: "Request sent" };

export function paymentCsv(rows) {
  const cell = (v) => {
    if (typeof v === "number") return String(v);
    const s = String(v ?? "");
    // Leading = + - @ would run as a formula when opened in Excel.
    const safe = /^[=+\-@]/.test(s) ? `'${s}` : s;
    return /[",\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
  };
  const when = (iso) => (iso ? new Date(iso).toLocaleString("sv-SE", { timeZone: "Asia/Kolkata" }).slice(0, 16) : "");
  const head = ["Date (IST)", "Type", "Status", "Amount (INR)", "Method", "Customer", "Phone", "Booking", "Trip", "Reference", "Recorded by", "Note"];
  return [head, ...rows.map((r) => [when(r.at), TYPE_WORDS[r.type], r.status, r.amount, r.method, r.name, r.phone, r.bookingReference, r.trip, r.reference, r.by, r.detail])]
    .map((line) => line.map(cell).join(","))
    .join("\n");
}
