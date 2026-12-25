import Link from "next/link";

const rupees = (n) => `₹${Math.round(n).toLocaleString("en-IN")}`;

/**
 * Trips as plain rows: name, length, price. Prices come from the live
 * catalogue at the moment the page is served, so a guide never quotes an old one.
 */
export default function TripList({ trips }) {
  if (!trips?.length) return null;
  return (
    <ul className="flex flex-col divide-y divide-paper-line rounded-2xl border border-paper-line bg-card">
      {trips.map((t) => (
        <li key={t.slug}>
          <Link href={t.path} className="flex items-center justify-between gap-4 px-4 py-3.5 hover:bg-paper-dim sm:px-5">
            <span className="min-w-0">
              <span className="block text-[15px] font-semibold leading-snug text-[#0b6b25]">{t.title}</span>
              <span className="mt-0.5 block text-[13px] text-paper-text-muted">
                {t.duration} · {t.kind === "group" ? "Group trip, fixed dates" : "Private trip, your dates"}
              </span>
            </span>
            {t.price > 0 && (
              <span className="shrink-0 text-right">
                <span className="block text-[11.5px] text-paper-text-faint">from</span>
                <span className="block text-[15px] font-bold text-paper-text">{rupees(t.price)}</span>
              </span>
            )}
          </Link>
        </li>
      ))}
    </ul>
  );
}

/** The few fields a row needs, from either kind of trip. */
export function tripRow(trip) {
  const group = !trip.outline;
  return {
    slug: trip.slug,
    title: trip.title,
    duration: trip.duration,
    kind: group ? "group" : "customized",
    path: `/${group ? "group-tours" : "customized-tours"}/${trip.slug}`,
    price: group ? trip.price : trip.fromPrice,
  };
}
