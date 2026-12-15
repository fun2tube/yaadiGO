/**
 * The two or three sentences at the top of the admin home: what matters
 * today, said the way a sharp colleague would say it over chai.
 *
 * Built from the same ranked jobs, leads and departures the page shows, so
 * the summary can never disagree with the screen under it. No model call,
 * no cost, no made-up figures: every number comes from a record.
 */
export function buildBriefing({ items = [], ranked = [], departures = [] }) {
  const lines = [];

  const urgent = items.find((i) => i.tone === "danger") ?? items.find((i) => i.tone === "warn");
  if (urgent) {
    lines.push(`${urgent.count} ${urgent.title}${urgent.hint ? `. ${urgent.hint}` : ""}.`);
  }

  const best = ranked[0];
  if (best) {
    const why = best.reasons[0] ? `: ${best.reasons[0].toLowerCase()}` : "";
    lines.push(`Best lead right now is ${best.lead.name}${why}.`);
  }

  const next = departures[0];
  if (next) {
    lines.push(
      next.capacity
        ? `Next departure is ${next.tripTitle}, ${next.taken} of ${next.capacity} seats taken.`
        : `Next departure is ${next.tripTitle}.`
    );
  }

  if (lines.length === 0) lines.push("A quiet day. Nothing is waiting on you.");
  return lines;
}
