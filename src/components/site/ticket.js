import Link from "next/link";
import NextImage from "next/image";

// Our own files and the travel backend's uploads go through Next's resizer;
// any other address is shown as it is.
const optimisable = (src) => src.startsWith("/") || src.startsWith("https://be.yaadigo.com/uploads/");

/**
 * A trip as a ticket: photo on the left, a torn perforation, the date and
 * price on the stub. Used in the chat, the leaving-soon board and anywhere a
 * trip is offered as something to grab rather than read about.
 *
 * Takes the slim trip shape (lib/site/slim-trips.js). `departure` is the date
 * this ticket is for; the link opens that trip with that date picked.
 */

const day = (iso) =>
  new Date(`${iso}T00:00:00`).toLocaleDateString("en-IN", { day: "numeric", month: "short" });
const weekday = (iso) => new Date(`${iso}T00:00:00`).toLocaleDateString("en-IN", { weekday: "short" });
const rupees = (n) => `₹${Math.round(n).toLocaleString("en-IN")}`;

export function seatTone(seats) {
  if (seats <= 3) return { dot: "bg-[#b3160b]", text: "text-[#b3160b]", label: `${seats} left` };
  if (seats <= 6) return { dot: "bg-[#ffb21f]", text: "text-[#8a5800]", label: `${seats} left` };
  return { dot: "bg-[#0b6b25]", text: "text-[#0b6b25]", label: `${seats} seats` };
}

export default function Ticket({ trip, departure, more = 0, compact = false, bite = "bg-[#f7f5ef]", className = "" }) {
  const d = departure ?? trip.departures?.[0];
  const href = d ? `/group-tours/${trip.slug}?d=${encodeURIComponent(d.id)}#book` : `/group-tours/${trip.slug}`;
  const tone = d ? seatTone(d.seatsLeft) : null;

  return (
    <Link
      href={href}
      className={`group relative flex overflow-hidden rounded-[20px] bg-white shadow-[0_6px_24px_-12px_rgb(0_57_10/0.35)] ring-1 ring-[#00390a]/8 transition-transform active:scale-[0.98] ${
        compact ? "w-[280px] flex-shrink-0" : "w-full"
      } ${className}`}
    >
      <div className={`relative flex-shrink-0 overflow-hidden bg-[#e3f3e6] ${compact ? "w-[92px]" : "w-[108px] sm:w-[132px]"}`}>
        {trip.photo && (
          // A 132 px thumbnail: Next sends a small WebP, not the full photo.
          <NextImage
            src={trip.photo}
            alt={trip.photoAlt || ""}
            fill
            sizes={compact ? "92px" : "(min-width: 640px) 132px, 108px"}
            quality={75}
            unoptimized={!optimisable(trip.photo)}
            className="object-cover transition-transform duration-500 group-hover:scale-105"
          />
        )}
        <span className="absolute left-2 top-2 rounded-full bg-white/90 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-[#00390a]">
          {trip.duration?.split("/").pop()?.trim()}
        </span>
      </div>

      <div className="min-w-0 flex-1 px-3.5 py-3">
        <p className="truncate text-[11px] font-semibold uppercase tracking-wide text-[#0b6b25]">{trip.destination}</p>
        <p className="mt-0.5 line-clamp-2 font-display text-[15.5px] font-bold leading-snug text-[#13221a]">{trip.title}</p>
        {tone && (
          <p className={`mt-1.5 flex items-center gap-1.5 text-[11.5px] font-semibold ${tone.text}`}>
            <span className={`h-1.5 w-1.5 rounded-full ${tone.dot}`} />
            {tone.label}
            {more > 0 && <span className="font-medium text-[#677169]">· +{more} more dates</span>}
          </p>
        )}
      </div>

      {/* The perforation: two half-circle bites and a dashed tear line. */}
      <div aria-hidden="true" className="relative w-0">
        <span className={`absolute -top-2 left-[-8px] h-4 w-4 rounded-full ${bite}`} />
        <span className={`absolute -bottom-2 left-[-8px] h-4 w-4 rounded-full ${bite}`} />
        <span className="absolute inset-y-3 left-[-1px] border-l-2 border-dashed border-[#00390a]/15" />
      </div>

      <div className="flex w-[84px] flex-shrink-0 flex-col items-center justify-center bg-[#fff7e6] px-2 text-center">
        {d ? (
          <>
            <span className="text-[10.5px] font-semibold uppercase text-[#8a5800]">{weekday(d.start)}</span>
            <span className="font-display text-[17px] font-extrabold leading-tight text-[#00390a]">{day(d.start)}</span>
            <span className="mt-1 text-[12.5px] font-bold text-[#13221a]">{rupees(d.price)}</span>
          </>
        ) : (
          <span className="text-[12px] font-semibold text-[#8a5800]">Dates soon</span>
        )}
      </div>
    </Link>
  );
}
