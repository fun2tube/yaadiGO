export const metadata = {
  title: "You're offline",
  robots: { index: false, follow: false },
};

export const dynamic = "force-static";

// Shown by the service worker (public/sw.js) when a page can't load because
// the phone has no connection. Nothing here needs the network.
export default function OfflinePage() {
  return (
    <main className="flex min-h-[70dvh] flex-col items-center justify-center px-6 text-center">
      <p className="text-[40px]" aria-hidden="true">⛰️</p>
      <h1 className="mt-3 font-display text-[26px] font-bold tracking-tight">No connection right now</h1>
      <p className="mt-2 max-w-sm text-[14.5px] leading-relaxed opacity-75">
        Mountains do that. Check your data or Wi‑Fi, then try again. Nothing you booked is affected.
      </p>
      <a href="" className="mt-6 rounded-full bg-[#0b6b25] px-6 py-3 text-[15px] font-bold text-white">
        Try again
      </a>
    </main>
  );
}
