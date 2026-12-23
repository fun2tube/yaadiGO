/** "2027-01-22" as people write it: 22 Jan 2027. Anything else is left as it is. */
export function plainDate(value) {
  const day = /^\d{4}-\d{2}-\d{2}/.exec(String(value ?? ""))?.[0];
  if (!day) return value || null;
  return new Date(`${day}T00:00:00Z`).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
}
