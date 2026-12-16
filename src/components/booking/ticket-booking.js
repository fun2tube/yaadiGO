"use client";

import { useEffect, useMemo, useState } from "react";
import { submitEnquiry } from "@/app/actions/enquiry";
import { useEnquiryAction } from "@/lib/analytics/track";
import WaitlistForm from "@/components/booking/waitlist-form";
import OnlineCheckout from "@/components/booking/online-checkout";
import { sellsOnline } from "@/lib/marketplace/checkout-shared";
import { formatDepartureRange, quoteBooking, sharingFor } from "@/lib/tours";

/**
 * Booking, the way people already book a bus or a film: pick a date from a
 * strip, tap seats for your group, see the price the whole time, lock it.
 * Three steps, one bar at the bottom of the phone that always says what you
 * pay and what comes next.
 *
 * The money rules are the old panel's, unchanged: the browser posts the
 * choices, the server prices them again. YaadiGo's own batches stay a seat
 * request the desk confirms (no card now); a partner's batch books and pays
 * online through OnlineCheckout.
 */

const rupees = (n) => `₹${Math.round(n).toLocaleString("en-IN")}`;
const STEPS = ["Date", "Seats", "Lock"];

const dayParts = (iso) => {
  const d = new Date(`${iso}T00:00:00`);
  return {
    wd: d.toLocaleDateString("en-IN", { weekday: "short" }),
    day: d.getDate(),
    mon: d.toLocaleDateString("en-IN", { month: "short" }),
  };
};

/** Seat count of a batch: its capacity, else the top of "10–16 travellers". */
function batchSize(tour, d) {
  if (Number.isFinite(d.capacity) && d.capacity > 0) return d.capacity;
  const nums = String(tour.groupSize || "").match(/\d+/g)?.map(Number) ?? [];
  return Math.max(d.seatsLeft, ...nums, 0) || Math.max(d.seatsLeft, 1);
}

/**
 * Which seats show as taken. Only the COUNT is real (capacity − seats left);
 * where they sit is a stable shuffle per batch so the map looks like a map
 * and doesn't jump around between visits. The note under it says so.
 */
function takenSeats(id, total, taken) {
  let h = 0;
  for (const c of id) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  const order = Array.from({ length: total }, (_, i) => i);
  for (let i = total - 1; i > 0; i--) {
    h = (h * 1103515245 + 12345) >>> 0;
    const j = h % (i + 1);
    [order[i], order[j]] = [order[j], order[i]];
  }
  return new Set(order.slice(0, Math.max(0, taken)));
}

function StepBar({ step, onPick }) {
  return (
    <ol className="flex items-center gap-1.5">
      {STEPS.map((label, i) => (
        <li key={label} className="flex flex-1 items-center gap-1.5">
          <button
            type="button"
            disabled={i > step}
            onClick={() => onPick(i)}
            className={`flex h-8 w-full items-center justify-center gap-1.5 rounded-full text-[12.5px] font-bold transition-colors ${
              i === step
                ? "bg-[#0b6b25] text-white"
                : i < step
                  ? "bg-[#e3f3e6] text-[#0b6b25]"
                  : "bg-[#f7f5ef] text-[#677169]"
            }`}
          >
            {i < step ? "✓" : i + 1} {label}
          </button>
        </li>
      ))}
    </ol>
  );
}

export default function TicketBooking({ tour }) {
  const shown = useMemo(
    () => (tour.departures ?? []).filter((d) => d.status !== "completed" && d.status !== "cancelled"),
    [tour.departures]
  );

  if (shown.length === 0) {
    return (
      <div id="book" className="scroll-mt-20 rounded-[28px] bg-white p-5 ring-1 ring-[#00390a]/10">
        <p className="font-display text-[22px] font-extrabold text-[#00390a]">Dates coming soon</p>
        <div className="mt-4">
          <WaitlistForm tour={tour} heading="Be first to hear" body="Leave your number and we tell you the moment dates are set." />
        </div>
      </div>
    );
  }
  return <Flow tour={tour} shown={shown} />;
}

function Flow({ tour, shown }) {
  const bookable = shown.filter((d) => d.bookable ?? d.status !== "soldout");
  const cheapest = bookable.length ? bookable.reduce((lo, d) => (d.price < lo.price ? d : lo)) : shown[0];

  const [step, setStep] = useState(0);
  const [departureId, setDepartureId] = useState(cheapest.id);
  const [picked, setPicked] = useState([]);
  const [sharingId, setSharingId] = useState(tour.sharing[0].id);
  const [pickupId, setPickupId] = useState(tour.pickups[0].id);
  const [shareNote, setShareNote] = useState("");
  const [state, formAction, pending] = useEnquiryAction(submitEnquiry);

  // A ticket from the chat or the home board arrives as ?d=<departure id>.
  useEffect(() => {
    const wanted = new URLSearchParams(window.location.search).get("d");
    if (wanted && shown.some((d) => d.id === wanted)) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- reading the address once on arrival
      setDepartureId(wanted);
      setStep(1);
    }
  }, [shown]);

  const departure = shown.find((d) => d.id === departureId) ?? cheapest;
  const soldOut = !(departure.bookable ?? departure.status !== "soldout");
  const online = sellsOnline(departure);
  const total = batchSize(tour, departure);
  const taken = useMemo(
    () => takenSeats(departure.id, total, total - Math.max(0, departure.seatsLeft)),
    [departure.id, total, departure.seatsLeft]
  );
  const travellers = Math.max(1, picked.length);
  const sharingOptions = sharingFor(tour, departure);
  const sharingChoice = sharingOptions.some((o) => o.id === sharingId) ? sharingId : sharingOptions[0].id;
  const quote = quoteBooking({ tour, departure, sharingId: sharingChoice, pickupId, travellers });

  const chooseDate = (id) => {
    setDepartureId(id);
    setPicked([]);
  };
  const toggleSeat = (i) =>
    setPicked((p) => (p.includes(i) ? p.filter((x) => x !== i) : p.length >= Math.min(10, departure.seatsLeft) ? p : [...p, i]));

  const go = (n) => {
    setStep(n);
    requestAnimationFrame(() => document.getElementById("book")?.scrollIntoView({ behavior: "smooth", block: "start" }));
  };

  async function share() {
    const url = window.location.href.split(/[?#]/)[0];
    const text = `${tour.title}, ${formatDepartureRange(departure)}. Coming?`;
    if (navigator.share) {
      try {
        await navigator.share({ title: tour.title, text, url });
      } catch {
        // closed the sheet
      }
      return;
    }
    window.open(`https://wa.me/?text=${encodeURIComponent(`${text} ${url}`)}`, "_blank", "noopener");
    setShareNote("Opened WhatsApp");
    setTimeout(() => setShareNote(""), 2000);
  }

  if (state.status === "success") {
    return (
      <div id="book" className="scroll-mt-20 overflow-hidden rounded-[28px] bg-[#0b6b25] text-white">
        <div className="p-6">
          <p className="text-[12px] font-bold uppercase tracking-widest text-[#ffb21f]">Seats requested</p>
          <p className="mt-1 font-display text-[28px] font-extrabold leading-tight">You&apos;re on the list.</p>
          <p className="mt-2 text-[14px] text-white/85">
            A travel expert confirms the batch has room and sends a payment link for {rupees(quote.advance)}. Nothing is
            charged until you use it.
          </p>
        </div>
        <div className="relative border-t-2 border-dashed border-white/25 bg-[#00390a] px-6 py-5">
          <span className="absolute -left-3 -top-3 h-6 w-6 rounded-full bg-[#f7f5ef]" />
          <span className="absolute -right-3 -top-3 h-6 w-6 rounded-full bg-[#f7f5ef]" />
          <dl className="grid grid-cols-3 gap-3 text-[12px]">
            <div><dt className="text-white/60">Trip</dt><dd className="font-bold">{tour.title}</dd></div>
            <div><dt className="text-white/60">Date</dt><dd className="font-bold">{formatDepartureRange(departure)}</dd></div>
            <div><dt className="text-white/60">Seats</dt><dd className="font-bold">{travellers}</dd></div>
          </dl>
        </div>
      </div>
    );
  }

  const errors = state.errors ?? {};
  const cta =
    soldOut ? null : step === 0 ? "Pick seats" : step === 1 ? (picked.length ? "Lock my seats" : "Tap a seat") : online ? null : pending ? "Locking…" : `Lock ${travellers === 1 ? "my seat" : `${travellers} seats`}`;
  const onCta = () => {
    if (step === 0) go(1);
    else if (step === 1 && picked.length) go(2);
  };

  return (
    <div id="book" className="scroll-mt-20 overflow-hidden rounded-[28px] bg-white ring-1 ring-[#00390a]/10 lg:shadow-[0_24px_60px_-30px_rgb(0_57_10/0.45)]">
      <div className="border-b border-[#00390a]/8 p-4">
        <StepBar step={step} onPick={go} />
      </div>

      <div className="p-4 sm:p-5">
        {step === 0 && (
          <section>
            <h2 className="font-display text-[22px] font-extrabold text-[#00390a]">Pick your date</h2>
            <div className="-mx-4 mt-3 flex snap-x gap-2.5 overflow-x-auto px-4 pb-2 [scrollbar-width:none] sm:-mx-5 sm:px-5">
              {shown.map((d) => {
                const p = dayParts(d.start);
                const full = !(d.bookable ?? d.status !== "soldout");
                const closed = d.status === "closed";
                const on = d.id === departureId;
                const dot = d.seatsLeft <= 3 ? "bg-[#b3160b]" : d.seatsLeft <= 6 ? "bg-[#ffb21f]" : "bg-[#0b6b25]";
                return (
                  <button
                    key={d.id}
                    type="button"
                    disabled={closed}
                    onClick={() => chooseDate(d.id)}
                    aria-pressed={on}
                    className={`flex w-[78px] flex-shrink-0 snap-start flex-col items-center rounded-2xl px-2 py-2.5 transition-all ${
                      on
                        ? "bg-[#0b6b25] text-white shadow-lg shadow-[#0b6b25]/30"
                        : full || closed
                          ? "bg-[#f7f5ef] text-[#677169] opacity-70"
                          : "bg-[#f7f5ef] text-[#13221a] ring-1 ring-[#00390a]/10 hover:ring-[#0b6b25]"
                    }`}
                  >
                    <span className={`text-[11px] font-semibold uppercase ${on ? "text-white/80" : ""}`}>{p.wd}</span>
                    <span className={`font-display text-[24px] font-extrabold leading-none ${full ? "line-through" : ""}`}>{p.day}</span>
                    <span className="text-[11px] font-semibold uppercase">{p.mon}</span>
                    <span className={`mt-1.5 text-[11.5px] font-bold ${on ? "text-[#ffb21f]" : ""}`}>
                      {full ? "Full" : closed ? "Closed" : `₹${(d.price / 1000).toFixed(d.price % 1000 ? 1 : 0)}k`}
                    </span>
                    {!full && !closed && <span className={`mt-1 h-1.5 w-6 rounded-full ${on ? "bg-white/70" : dot}`} />}
                  </button>
                );
              })}
            </div>
            <p className="mt-3 text-[13.5px] text-[#4d5a51]">
              <span className="font-semibold text-[#13221a]">{formatDepartureRange(departure)}</span>
              {soldOut ? " · this batch is full" : ` · ${departure.seatsLeft} seats left`}
              {departure.guaranteed ? " · Guaranteed to run" : ""}
            </p>
            <p className="mt-1 flex items-center gap-3 text-[11.5px] text-[#677169]">
              <span className="flex items-center gap-1"><span className="h-1.5 w-3 rounded-full bg-[#0b6b25]" />Plenty</span>
              <span className="flex items-center gap-1"><span className="h-1.5 w-3 rounded-full bg-[#ffb21f]" />Filling</span>
              <span className="flex items-center gap-1"><span className="h-1.5 w-3 rounded-full bg-[#b3160b]" />Last few</span>
            </p>
            {soldOut && (
              <div className="mt-4">
                <WaitlistForm
                  tour={tour}
                  departure={departure}
                  travellers={2}
                  heading="This batch is full"
                  body="Pick another date above, or join the waitlist. If a seat opens, we call you first."
                />
              </div>
            )}
          </section>
        )}

        {step === 1 && (
          <section>
            <div className="flex items-baseline justify-between gap-3">
              <h2 className="font-display text-[22px] font-extrabold text-[#00390a]">Tap seats for your group</h2>
              <span className="text-[12.5px] font-semibold text-[#4d5a51]">{departure.seatsLeft} open</span>
            </div>
            <div className="mx-auto mt-4 max-w-[300px] rounded-[24px] bg-[#f7f5ef] p-4">
              <div className="mb-3 flex items-center justify-between text-[11px] font-semibold uppercase tracking-wide text-[#677169]">
                <span>Front</span>
                <span className="rounded-full bg-white px-2 py-0.5 ring-1 ring-[#00390a]/10">Your trip lead</span>
              </div>
              <div className="grid grid-cols-[1fr_1fr_14px_1fr_1fr] gap-2">
                {Array.from({ length: total }, (_, i) => {
                  const isTaken = taken.has(i);
                  const on = picked.includes(i);
                  const seat = (
                    <button
                      key={i}
                      type="button"
                      disabled={isTaken}
                      onClick={() => toggleSeat(i)}
                      aria-label={isTaken ? "Taken" : on ? "Your seat, tap to remove" : "Open seat"}
                      aria-pressed={on}
                      className={`relative aspect-square rounded-t-[12px] rounded-b-[6px] border-b-4 transition-transform active:scale-90 ${
                        isTaken
                          ? "border-[#00390a]/15 bg-[#00390a]/10"
                          : on
                            ? "border-[#c98500] bg-[#ffb21f]"
                            : "border-[#0b6b25]/40 bg-white ring-1 ring-[#0b6b25]/40 hover:bg-[#e3f3e6]"
                      }`}
                    >
                      {on && <span className="text-[13px] font-extrabold text-[#00390a]">{picked.indexOf(i) + 1}</span>}
                    </button>
                  );
                  // An aisle after every second seat, like a coach.
                  return i % 4 === 2 ? [<span key={`aisle-${i}`} />, seat] : seat;
                })}
              </div>
              <div className="mt-3 flex justify-center gap-3 text-[11px] text-[#4d5a51]">
                <span className="flex items-center gap-1"><span className="h-3 w-3 rounded bg-white ring-1 ring-[#0b6b25]/40" />Open</span>
                <span className="flex items-center gap-1"><span className="h-3 w-3 rounded bg-[#ffb21f]" />Yours</span>
                <span className="flex items-center gap-1"><span className="h-3 w-3 rounded bg-[#00390a]/10" />Taken</span>
              </div>
            </div>
            <p className="mt-2 text-center text-[11.5px] text-[#677169]">
              Seats count your group. Where you sit on the trip is sorted on day one.
            </p>

            <h3 className="mt-5 text-[12px] font-bold uppercase tracking-wide text-[#4d5a51]">Room</h3>
            <div className="mt-2 flex flex-wrap gap-2">
              {sharingOptions.map((o) => (
                <button
                  key={o.id}
                  type="button"
                  onClick={() => setSharingId(o.id)}
                  className={`rounded-full px-3.5 py-2 text-[13px] font-semibold ${
                    o.id === sharingChoice ? "bg-[#00390a] text-white" : "bg-[#f7f5ef] text-[#13221a] ring-1 ring-[#00390a]/10"
                  }`}
                >
                  {o.label}
                  <span className="ml-1 opacity-75">{o.delta === 0 ? "" : `+₹${o.delta.toLocaleString("en-IN")}`}</span>
                </button>
              ))}
            </div>
            {tour.pickups.length > 1 && (
              <>
                <h3 className="mt-4 text-[12px] font-bold uppercase tracking-wide text-[#4d5a51]">Joining from</h3>
                <div className="mt-2 flex flex-wrap gap-2">
                  {tour.pickups.map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => setPickupId(p.id)}
                      className={`rounded-full px-3.5 py-2 text-[13px] font-semibold ${
                        p.id === pickupId ? "bg-[#00390a] text-white" : "bg-[#f7f5ef] text-[#13221a] ring-1 ring-[#00390a]/10"
                      }`}
                    >
                      {p.city}
                      {p.delta !== 0 && <span className="ml-1 opacity-75">{p.delta > 0 ? "+" : "−"}₹{Math.abs(p.delta).toLocaleString("en-IN")}</span>}
                    </button>
                  ))}
                </div>
              </>
            )}
          </section>
        )}

        {step === 2 && (
          <section>
            <h2 className="font-display text-[22px] font-extrabold text-[#00390a]">Lock it in</h2>
            <div className="relative mt-3 overflow-hidden rounded-[20px] bg-[#fff7e6] p-4">
              <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-[13px]">
                <div><dt className="text-[#8a5800]">Date</dt><dd className="font-bold text-[#13221a]">{formatDepartureRange(departure)}</dd></div>
                <div><dt className="text-[#8a5800]">Seats</dt><dd className="font-bold text-[#13221a]">{travellers} · {quote.sharing.label}</dd></div>
                <div><dt className="text-[#8a5800]">Trip total</dt><dd className="font-bold text-[#13221a]">{rupees(quote.total)}</dd></div>
                <div><dt className="text-[#8a5800]">Pay now</dt><dd className="font-display text-[18px] font-extrabold text-[#0b6b25]">{rupees(quote.advance)}</dd></div>
              </dl>
              <p className="mt-2 border-t border-dashed border-[#8a5800]/30 pt-2 text-[12px] text-[#4d5a51]">
                {online ? "The rest is paid to the trip team." : "The rest is due before departure."} {rupees(quote.balance)} balance.
              </p>
            </div>

            {online ? (
              <div className="mt-4">
                <OnlineCheckout
                  tour={tour}
                  departure={departure}
                  sharingId={sharingChoice}
                  pickupId={pickupId}
                  travellers={travellers}
                  advance={quote.advance}
                  total={quote.total}
                />
              </div>
            ) : (
              <form id="ticket-form" action={formAction} className="mt-4 flex flex-col gap-2.5">
                <input type="hidden" name="source" value="fixed-departure-booking" />
                <input type="hidden" name="destination" value={tour.title} />
                <input type="hidden" name="bookingTripSlug" value={tour.slug} />
                <input type="hidden" name="bookingDepartureId" value={departure.id} />
                <input type="hidden" name="bookingSharingId" value={sharingChoice} />
                <input type="hidden" name="bookingPickupId" value={pickupId} />
                <input type="hidden" name="dates" value={formatDepartureRange(departure)} />
                <input type="hidden" name="groupSize" value={travellers} />
                <input
                  type="hidden"
                  name="message"
                  value={[
                    `BOOKING REQUEST — ${tour.title}`,
                    `Departure: ${formatDepartureRange(departure)} (${departure.id})`,
                    `Sharing: ${quote.sharing.label}`,
                    `Joining from: ${quote.pickup.city}`,
                    `Travellers: ${travellers}`,
                    `Per person: ₹${quote.perPerson.toLocaleString("en-IN")}`,
                    `Total: ₹${quote.total.toLocaleString("en-IN")}`,
                    `Advance due: ₹${quote.advance.toLocaleString("en-IN")}`,
                    `Seats left on batch at request time: ${departure.seatsLeft}`,
                  ].join("\n")}
                />
                <div aria-hidden="true" className="absolute left-[-9999px] h-0 w-0 overflow-hidden">
                  <label>
                    Company website
                    <input type="text" name="company_website" tabIndex={-1} autoComplete="off" />
                  </label>
                </div>
                {state.message && (
                  <p role="alert" className="rounded-2xl bg-[#fde7e4] px-3.5 py-2.5 text-[12.5px] font-semibold text-[#b3160b]">
                    {state.message}
                  </p>
                )}
                <input name="name" required placeholder="Your name" autoComplete="name" className="h-12 rounded-2xl bg-[#f7f5ef] px-4 text-[15px] outline-none ring-[#0b6b25] focus:ring-2" />
                <input name="phone" required type="tel" placeholder="Mobile number" autoComplete="tel" className="h-12 rounded-2xl bg-[#f7f5ef] px-4 text-[15px] outline-none ring-[#0b6b25] focus:ring-2" />
                <input name="email" type="email" placeholder="Email (optional)" autoComplete="email" className="h-12 rounded-2xl bg-[#f7f5ef] px-4 text-[15px] outline-none ring-[#0b6b25] focus:ring-2" />
                {(errors.name || errors.phone || errors.email) && (
                  <p role="alert" className="text-[12.5px] font-semibold text-[#b3160b]">{errors.name ?? errors.phone ?? errors.email}</p>
                )}
                <p className="text-[12px] text-[#677169]">No card now. We confirm the seats and send a payment link for {rupees(quote.advance)}.</p>
              </form>
            )}
          </section>
        )}
      </div>

      {/* The bar: price and the next step, always in reach. Fixed to the
          bottom of a phone; part of the card on a desktop. */}
      <div className="no-print fixed inset-x-0 bottom-0 z-50 border-t border-[#00390a]/10 bg-white/95 px-4 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3 backdrop-blur-xl lg:static lg:z-auto lg:bg-white lg:pb-4">
        <div className="mx-auto flex max-w-xl items-center gap-2.5">
          <div className="min-w-0 flex-1 leading-tight">
            <p className="text-[11.5px] text-[#4d5a51]">
              {travellers} {travellers === 1 ? "seat" : "seats"} · {dayParts(departure.start).day} {dayParts(departure.start).mon}
            </p>
            <p className="font-display text-[19px] font-extrabold text-[#13221a]">
              {rupees(quote.total)}
              <span className="ml-1.5 text-[11.5px] font-semibold text-[#0b6b25]">{rupees(quote.advance)} now</span>
            </p>
          </div>
          <button
            type="button"
            onClick={share}
            aria-label="Share this trip"
            className="flex h-12 w-12 flex-shrink-0 items-center justify-center rounded-full bg-[#f7f5ef] text-[#00390a] active:scale-90"
          >
            {shareNote ? (
              <span className="text-[10px] font-bold">✓</span>
            ) : (
              <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M4 12v7a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-7M16 6l-4-4-4 4M12 2v13" />
              </svg>
            )}
          </button>
          {cta && (
            <button
              type={step === 2 ? "submit" : "button"}
              form={step === 2 ? "ticket-form" : undefined}
              onClick={step === 2 ? undefined : onCta}
              disabled={(step === 1 && !picked.length) || pending}
              className="h-12 flex-shrink-0 rounded-full bg-[#ffb21f] px-5 text-[14.5px] font-extrabold text-[#00390a] transition-transform active:scale-95 disabled:opacity-50"
            >
              {cta} →
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
