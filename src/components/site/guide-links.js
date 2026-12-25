import Link from "next/link";

/** Guides to read before booking a trip. Shows nothing when none match. */
export default function GuideLinks({ guides, className = "" }) {
  if (!guides?.length) return null;
  return (
    <section className={className}>
      <h2 className="font-display text-[20px] font-bold text-[#00390a]">Read before you book</h2>
      <ul className="mt-3 flex flex-col divide-y divide-paper-line">
        {guides.map((g) => (
          <li key={g.slug} className="py-3">
            <Link href={`/blog/${g.slug}`} className="text-[15px] font-semibold text-[#0b6b25] hover:underline">
              {g.title}
            </Link>
            {g.excerpt && <p className="mt-0.5 text-[13.5px] leading-relaxed text-paper-text-muted">{g.excerpt}</p>}
          </li>
        ))}
      </ul>
    </section>
  );
}
