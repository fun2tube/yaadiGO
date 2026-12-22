/**
 * What the person told the assistant about a quotation, handed to the builder.
 *
 * Through sessionStorage, not the address: it can hold details of a customer's
 * trip, and an address ends up in logs and history. Read once.
 */
const KEY = "yaadigo-quote-ask";

export function leaveQuoteAsk(leadId, ask) {
  try { sessionStorage.setItem(KEY, JSON.stringify({ leadId, ask })); } catch { /* it drafts from the enquiry alone */ }
}

export function takeQuoteAsk(leadId) {
  try {
    const left = JSON.parse(sessionStorage.getItem(KEY));
    sessionStorage.removeItem(KEY);
    return left?.leadId === leadId ? left.ask : null;
  } catch {
    return null;
  }
}
