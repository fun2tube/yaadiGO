/**
 * A small in-memory brake for the public booking routes, the same kind the
 * staff login uses: per server instance, enough to stop a script holding every
 * seat on a trip by starting checkouts in a loop.
 */
export function makeBrake({ windowMs, max }) {
  const seen = new Map();
  return {
    tooMany(key, now = Date.now()) {
      const recent = (seen.get(key) ?? []).filter((t) => now - t < windowMs);
      seen.set(key, recent);
      return recent.length >= max;
    },
    note(key, now = Date.now()) {
      seen.set(key, [...(seen.get(key) ?? []), now]);
    },
  };
}

export function clientIp(request) {
  return (
    (request.headers.get("x-forwarded-for") ?? "").split(",")[0].trim() ||
    "unknown"
  );
}
