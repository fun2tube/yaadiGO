/**
 * Matching for the admin search box. Client-safe: the command palette uses
 * it to filter screens and actions as you type, and the server uses it for
 * bookings, trips and agents.
 */

const normalise = (value) =>
  String(value ?? "")
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "");

/** Phone numbers are typed every way there is: +91 98…, 098…, 98 76… */
const digitsOnly = (value) => String(value ?? "").replace(/\D+/g, "");

/**
 * Score one row against the query; 0 means no match.
 *
 * A field that starts with the query beats one that merely contains it, and a
 * word boundary beats the middle of a word — so "chop" puts Chopta above
 * "Mocha Chopper Tour". Every word of the query has to appear somewhere.
 */
export function matchScore(query, fields) {
  const words = normalise(query).split(/\s+/).filter(Boolean);
  if (words.length === 0) return 0;
  const values = fields.filter((f) => f !== null && f !== undefined && f !== "").map(normalise);
  if (values.length === 0) return 0;

  const queryDigits = digitsOnly(query);
  if (queryDigits.length >= 4) {
    const hit = fields.some((f) => digitsOnly(f).length >= 4 && digitsOnly(f).includes(queryDigits.slice(-10)));
    if (hit) return 100;
  }

  let score = 0;
  for (const word of words) {
    let best = 0;
    values.forEach((value, index) => {
      // Earlier fields are the ones that name the thing; they weigh more.
      const weight = Math.max(1, 4 - index);
      if (value === word) best = Math.max(best, 12 * weight);
      else if (value.startsWith(word)) best = Math.max(best, 8 * weight);
      else if (new RegExp(`\\b${word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`).test(value)) best = Math.max(best, 5 * weight);
      else if (value.includes(word)) best = Math.max(best, 2 * weight);
    });
    if (best === 0) return 0;
    score += best;
  }
  return score;
}

/** Rows that match, best first; ties keep their original order. */
export function rankMatches(query, rows, fieldsOf) {
  return rows
    .map((row, index) => ({ row, index, score: matchScore(query, fieldsOf(row)) }))
    .filter((entry) => entry.score > 0)
    .sort((a, b) => b.score - a.score || a.index - b.index)
    .map((entry) => entry.row);
}
