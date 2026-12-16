import Link from "next/link";

/**
 * The frame for joining and signing in: a dark band with the pitch on top
 * (left on wide screens), the form on a light sheet that rises over it.
 */
export default function AuthShell({ eyebrow, title, lead, points = [], children }) {
  return (
    <div className="min-h-dvh bg-night lg:grid lg:grid-cols-[1.05fr_1fr]">
      <section className="relative overflow-hidden px-5 pb-16 pt-8 text-night-text sm:px-10 lg:flex lg:flex-col lg:justify-between lg:p-14">
        <div aria-hidden="true" className="pointer-events-none absolute -right-24 -top-24 size-72 rounded-full bg-iris/40 blur-3xl" />
        <div aria-hidden="true" className="pointer-events-none absolute -bottom-32 left-10 size-64 rounded-full bg-lime/20 blur-3xl" />
        <Link href="/" className="relative font-grotesk text-[20px] font-extrabold tracking-tight">
          yaadigo<span className="text-lime"> partner</span>
        </Link>
        <div className="relative mt-10 max-w-lg lg:mt-0">
          <p className="text-[12px] font-semibold uppercase tracking-[0.14em] text-lime">{eyebrow}</p>
          <h1 className="mt-3 font-grotesk text-[34px] font-extrabold leading-[1.02] sm:text-[44px] lg:text-[54px]">{title}</h1>
          {lead ? <p className="mt-4 max-w-md text-[15px] leading-relaxed text-night-mute">{lead}</p> : null}
          {points.length ? (
            <ul className="-mx-5 mt-6 flex gap-2 overflow-x-auto px-5 [scrollbar-width:none] sm:mx-0 sm:flex-wrap sm:px-0">
              {points.map((p) => (
                <li key={p} className="shrink-0 rounded-full bg-night-raised px-3.5 py-1.5 text-[13px] font-medium text-night-text ring-1 ring-night-line">
                  {p}
                </li>
              ))}
            </ul>
          ) : null}
        </div>
        <p className="relative hidden text-[12.5px] text-night-mute lg:block">YaadiGo sells the seats. You run the trip.</p>
      </section>

      <section className="rise-in relative -mt-8 rounded-t-[32px] bg-mist-card px-5 pb-12 pt-7 text-graphite sm:px-10 lg:mt-0 lg:flex lg:items-center lg:rounded-none lg:px-14">
        <div className="mx-auto w-full max-w-md">{children}</div>
      </section>
    </div>
  );
}
