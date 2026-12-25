/** The plain answer at the top of a trip page, with the same facts as a list. */
export default function InShort({ answer, facts, className = "" }) {
  if (!answer) return null;
  return (
    <section aria-labelledby="in-short" className={`rounded-2xl border border-paper-line bg-card p-5 sm:p-6 ${className}`}>
      <h2 id="in-short" className="font-display text-[20px] font-bold text-[#00390a]">In short</h2>
      <p className="mt-2 text-[15px] leading-relaxed text-paper-text">{answer}</p>
      {facts?.length > 0 && (
        <dl className="mt-4 grid grid-cols-2 gap-x-5 gap-y-3 border-t border-paper-line pt-4 sm:grid-cols-3">
          {facts.map((f) => (
            <div key={f.label}>
              <dt className="text-[11.5px] font-semibold text-paper-text-faint">{f.label}</dt>
              <dd className="mt-0.5 text-[14px] font-semibold leading-snug text-paper-text">{f.value}</dd>
            </div>
          ))}
        </dl>
      )}
    </section>
  );
}
