import { ratingSummary } from "@/lib/reviews/shared";

/**
 * Approved reviews on a trip page. Renders nothing until there is at least
 * one: no placeholder stars, no "be the first" filler.
 */
export default function TripReviews({ reviews }) {
  const summary = ratingSummary(reviews);
  if (!summary) return null;
  return (
    <section id="reviews" className="px-4 py-12 sm:px-6">
      <div className="mx-auto max-w-6xl">
        <p className="text-[12px] font-bold uppercase tracking-widest text-[#0b6b25]">From people who went</p>
        <h2 className="mt-1 font-display text-[30px] font-extrabold text-[#00390a] sm:text-[38px]">
          {summary.average} <span className="text-[#ffb21f]">★</span>{" "}
          <span className="text-[18px] font-bold text-[#4d5a51]">from {summary.count} traveller{summary.count === 1 ? "" : "s"}</span>
        </h2>
        <ul className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {reviews.slice(0, 12).map((r) => (
            <li key={r.id} className="rounded-[22px] bg-white p-5 ring-1 ring-[#00390a]/10">
              <p className="text-[15px] text-[#ffb21f]" aria-label={`${r.rating} out of 5`}>
                {"★".repeat(r.rating)}
                <span className="text-[#00390a]/15">{"★".repeat(5 - r.rating)}</span>
              </p>
              <p className="mt-2 text-[14.5px] leading-relaxed text-[#00390a]">{r.text}</p>
              <p className="mt-3 text-[12.5px] font-semibold text-[#7b857e]">
                {r.name} · went {new Date(`${r.departureStart}T00:00:00+05:30`).toLocaleDateString("en-IN", { month: "short", year: "numeric" })}
              </p>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
