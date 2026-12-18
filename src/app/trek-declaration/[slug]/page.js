import { notFound } from "next/navigation";
import DeclarationForm from "@/components/declaration-form";
import { declarationTrip } from "@/lib/declarations";

// A traveller's health answers: never in search results or AI indexes.
export const metadata = {
  title: "Medical and fitness declaration",
  robots: { index: false, follow: false, nocache: true },
};

/**
 * The signing link sent after booking, for example
 * /trek-declaration/kedarkantha-trek?date=2026-12-25&ref=YG-1234.
 * Every traveller in a group signs their own copy.
 */
export default async function DeclarationPage({ params, searchParams }) {
  const { slug } = await params;
  const trip = declarationTrip(slug);
  if (!trip) notFound();
  const query = await searchParams;
  const date = /^\d{4}-\d{2}-\d{2}$/.test(String(query?.date ?? "")) ? String(query.date) : "";
  const ref = String(query?.ref ?? "").replace(/[^\w-]/g, "").slice(0, 40);

  return (
    <main className="mx-auto max-w-2xl px-4 pb-24 pt-24 sm:px-6">
      <p className="text-[12.5px] font-extrabold uppercase tracking-wide text-[#00390a]/70">{trip.title}</p>
      <h1 className="mt-1 font-display text-[32px] font-extrabold leading-tight text-[#00390a]">Medical and fitness declaration</h1>
      <p className="mt-3 text-[15px] leading-relaxed text-paper-text">
        Every traveller signs this before the trek; no doctor&apos;s certificate is needed. It takes about three minutes. The trek goes
        up to {trip.maxAltitude.replace(/^Summit about /, "")} in snow, so please answer honestly: it helps your trek leader keep you
        safe.
      </p>
      <div className="mt-8">
        <DeclarationForm trip={trip} prefill={{ date, ref }} />
      </div>
    </main>
  );
}
