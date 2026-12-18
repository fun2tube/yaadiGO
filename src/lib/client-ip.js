/**
 * The visitor's address, as the proxy saw it.
 *
 * nginx-proxy sets X-Real-IP to the address that connected and APPENDS that
 * address to X-Forwarded-For — so the FIRST X-Forwarded-For entry is whatever
 * the visitor typed, and keying sign-in limits on it let a script dodge them
 * with a new made-up address per try (found 2026-12-18). Trust X-Real-IP,
 * else the LAST X-Forwarded-For entry, which our proxy wrote.
 */
export function clientIp(source) {
  const h = source?.headers ?? source;
  const real = h?.get?.("x-real-ip")?.trim();
  if (real) return real;
  const chain = h?.get?.("x-forwarded-for")?.split(",").map((s) => s.trim()).filter(Boolean) ?? [];
  return chain.at(-1) || null;
}
