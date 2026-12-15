import MyTripsForm from "@/components/booking/my-trips-form";

/**
 * Find a booking again: the code on the ticket plus the phone number it was
 * booked with. Nothing here is worth indexing.
 */
export const metadata = { title: "My trips", robots: { index: false, follow: true } };

export default function MyTripsPage() {
  return (
    <main className="mx-auto w-full max-w-md px-4 pb-32 pt-10">
      <h1 className="font-display text-[26px] font-bold text-paper-text">My trips</h1>
      <p className="mt-1.5 text-[14px] leading-relaxed text-paper-text-muted">
        Open your booking with the code on your ticket and the phone number you booked with.
      </p>
      <MyTripsForm />
    </main>
  );
}
