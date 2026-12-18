import Link from "next/link";
import { couponHeadline } from "@/lib/offers/shared";

const TONES = ["bg-[#00390a] text-white", "bg-[#ffb21f] text-[#00390a]", "bg-[#b3160b] text-white"];

const isSitePath = (link) => typeof link === "string" && link.startsWith("/");

function PromoCard({ promo, tone }) {
  const body = (
    <div className={`relative flex h-full min-h-[148px] overflow-hidden rounded-[26px] ${tone}`}>
      <div className="relative z-10 flex flex-1 flex-col justify-between gap-3 p-5">
        <div>
          <p className="font-display text-[22px] font-extrabold leading-tight">{promo.title}</p>
          {promo.line && <p className="mt-1 max-w-[34ch] text-[14px] leading-snug opacity-90">{promo.line}</p>}
        </div>
        {promo.code && (
          <span className="w-fit rounded-full border-2 border-dashed border-current px-3 py-1 font-mono text-[13px] font-bold tracking-wider">
            {promo.code}
          </span>
        )}
      </div>
      {promo.image?.url && (
        // eslint-disable-next-line @next/next/no-img-element -- admin-picked promo picture
        <img src={promo.image.url} alt={promo.image.alt || ""} loading="lazy" decoding="async" className="w-[38%] shrink-0 object-cover" />
      )}
    </div>
  );
  if (!promo.link) return body;
  return isSitePath(promo.link) ? (
    <Link href={promo.link} className="block transition-transform hover:-translate-y-0.5">{body}</Link>
  ) : (
    <a href={promo.link} target="_blank" rel="noopener" className="block transition-transform hover:-translate-y-0.5">{body}</a>
  );
}

/** Home page promo banners. Renders nothing until a promo is switched on in admin. */
export function PromoStrip({ promos }) {
  if (!promos?.length) return null;
  return (
    <section aria-label="Offers" className="px-4 pb-4 sm:px-6">
      <div className="mx-auto flex max-w-6xl snap-x gap-3 overflow-x-auto pb-2 [scrollbar-width:none] sm:grid sm:grid-cols-2 sm:overflow-visible lg:grid-cols-3">
        {promos.map((p, i) => (
          <div key={`${p.title}-${i}`} className="w-[85%] shrink-0 snap-start sm:w-auto">
            <PromoCard promo={p} tone={TONES[i % TONES.length]} />
          </div>
        ))}
      </div>
    </section>
  );
}

/** One offer code as a ticket stub. */
export function CouponStub({ coupon, tripNames }) {
  const limits = [
    coupon.minTravellers > 1 ? `${coupon.minTravellers}+ travellers` : null,
    coupon.type === "percent" && coupon.maxDiscount ? `up to ₹${coupon.maxDiscount.toLocaleString("en-IN")}` : null,
    coupon.validTo ? `till ${new Date(`${coupon.validTo}T00:00:00+05:30`).toLocaleDateString("en-IN", { day: "numeric", month: "short" })}` : null,
    coupon.trips?.length ? coupon.trips.map((s) => tripNames.get(s) ?? s).join(", ") : "any trip you book online",
  ].filter(Boolean);
  return (
    <li className="flex overflow-hidden rounded-[22px] bg-white shadow-sm ring-1 ring-[#00390a]/10">
      <div className="flex w-28 shrink-0 flex-col items-center justify-center border-r-2 border-dashed border-[#00390a]/20 bg-[#ffb21f] px-2 py-4 text-center text-[#00390a]">
        <span className="font-display text-[22px] font-extrabold leading-none">{couponHeadline(coupon)}</span>
      </div>
      <div className="flex-1 p-4">
        <p className="font-mono text-[16px] font-bold tracking-wider text-[#00390a]">{coupon.code}</p>
        {coupon.label && <p className="mt-0.5 text-[14px] text-[#4d5a51]">{coupon.label}</p>}
        <p className="mt-1.5 text-[12.5px] text-[#7b857e]">{limits.join(" · ")}</p>
      </div>
    </li>
  );
}
