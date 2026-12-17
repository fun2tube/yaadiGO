// "Mon-Sat 09:00-18:30" (the admin's Hours field) -> OpeningHoursSpecification.
// Anything it can't read is left out rather than guessed.
const DAY = { mon: "Monday", tue: "Tuesday", wed: "Wednesday", thu: "Thursday", fri: "Friday", sat: "Saturday", sun: "Sunday" };
const ORDER = Object.keys(DAY);
export function openingHoursSchema(text) {
  const specs = [];
  for (const part of String(text ?? "").split(/[;,]/)) {
    const m = part.trim().toLowerCase().match(/^(mon|tue|wed|thu|fri|sat|sun)[a-z]*\s*(?:[-–]\s*(mon|tue|wed|thu|fri|sat|sun)[a-z]*)?\s+(\d{1,2}):(\d{2})\s*[-–]\s*(\d{1,2}):(\d{2})$/);
    if (!m) continue;
    const from = ORDER.indexOf(m[1]);
    const to = m[2] ? ORDER.indexOf(m[2]) : from;
    if (to < from) continue;
    specs.push({
      "@type": "OpeningHoursSpecification",
      dayOfWeek: ORDER.slice(from, to + 1).map((d) => DAY[d]),
      opens: `${m[3].padStart(2, "0")}:${m[4]}`,
      closes: `${m[5].padStart(2, "0")}:${m[6]}`,
    });
  }
  return specs.length ? specs : null;
}
