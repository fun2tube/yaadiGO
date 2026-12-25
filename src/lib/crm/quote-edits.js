/**
 * Unsaved edits, and the Send buttons that are not in the form.
 *
 * The quotation page has its Send buttons at the top and the prices further
 * down. Someone who changed a price and tapped Send at the top sent the last
 * SAVED price. Every such button now asks the form to save first.
 */
const EVENT = "yaadigo:keep-quote-edits";

/** True once whatever was being typed is saved; false if it could not be. */
export async function keepQuoteEdits() {
  const jobs = [];
  window.dispatchEvent(new CustomEvent(EVENT, { detail: { jobs } }));
  return (await Promise.all(jobs)).every(Boolean);
}

/** The form's side: `save` returns something truthy when it worked. */
export function onKeepQuoteEdits(save) {
  const listener = (event) => event.detail.jobs.push(save());
  window.addEventListener(EVENT, listener);
  return () => window.removeEventListener(EVENT, listener);
}
