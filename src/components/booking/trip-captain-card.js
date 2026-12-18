import { initialsOf } from "@/lib/trip-captain";

/**
 * "Your Trip Captain": who travels with the group. A photo when there is one,
 * otherwise their initials in a circle. Renders nothing without a captain.
 */
export default function TripCaptainCard({ captain, compact = false }) {
  if (!captain) return null;
  const size = compact ? "h-11 w-11 text-[14px]" : "h-16 w-16 text-[20px]";
  return (
    <div className={`flex items-center gap-3 rounded-2xl bg-[#e3f3e6] ${compact ? "px-3 py-2.5" : "px-4 py-3.5"}`}>
      <span
        className={`flex flex-shrink-0 items-center justify-center overflow-hidden rounded-full bg-[#0b6b25] font-display font-extrabold text-white ring-2 ring-white ${size}`}
      >
        {captain.photoUrl ? (
          // eslint-disable-next-line @next/next/no-img-element -- small avatar, any library URL
          <img src={captain.photoUrl} alt={`${captain.name}, Trip Captain`} loading="lazy" decoding="async" className="h-full w-full object-cover" />
        ) : (
          <span aria-hidden="true">{initialsOf(captain.name)}</span>
        )}
      </span>
      <div className="min-w-0">
        <p className="text-[11px] font-bold uppercase tracking-widest text-[#0b6b25]">Your Trip Captain</p>
        <p className={`font-display font-extrabold leading-tight text-[#00390a] ${compact ? "text-[15px]" : "text-[18px]"}`}>{captain.name}</p>
        {captain.about ? <p className="mt-0.5 text-[12.5px] leading-snug text-[#4d5a51]">{captain.about}</p> : null}
      </div>
    </div>
  );
}
