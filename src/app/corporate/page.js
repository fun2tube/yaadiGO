import Link from "next/link";
import BrandLogo from "@/components/brand-logo";
import SiteFooter from "@/components/site-footer";
import Reveal from "@/components/reveal";
import Editable from "@/components/cms/editable";
import CorporateBrief from "@/components/corporate/corporate-brief";
import { CORPORATE_MODES as MODES } from "@/lib/site/corporate";
import { SITE_URL, quickEnquiryHref } from "@/lib/site";
import { WhatsAppIcon, ChevronIcon } from "@/components/icons";
import { withShareCard } from "@/lib/seo/page-meta";

// Served at corporate.yaadigo.com via src/proxy.js, and at /corporate on the
// main domain. Links stay relative ("?for=…", "#brief") so they work on both.
export const metadata = withShareCard({
  title: { absolute: "YaadiGo for Companies: Team Offsites, MICE & Travel Desk" },
  description:
    "Team offsites, conferences, incentive trips and business travel. Send YaadiGo a short brief and get options and prices back.",
  alternates: { canonical: "/corporate" },
  openGraph: {
    type: "website",
    title: "YaadiGo for Companies",
    description: "Offsites, MICE and business travel, planned from one short brief.",
    url: "/corporate",
    images: [{ url: "/opengraph-image", width: 1200, height: 630, alt: "YaadiGo for Companies" }],
  },
});

// Real client logos and quotes go here, with their written permission. The
// section stays hidden while these are empty, so visitors never see a
// placeholder. Shape: { name, logo } and { quote, name, role, company }.
const CLIENTS = [];
const QUOTES = [];

const OFFERS = [
  {
    key: "offsite",
    tone: "bg-[#ffb21f] text-[#00390a]",
    sub: "text-[#00390a]/75",
    title: "Team offsites & group trips",
    points: ["2 to 4 day offsites near your city", "Stays, travel, food and activities in one plan", "Workations and celebration trips"],
  },
  {
    key: "mice",
    tone: "bg-[#0b6b25] text-white",
    sub: "text-white/75",
    title: "MICE: meetings, incentives, conferences, events",
    points: ["Venues and rooms for the whole group", "Incentive trips for your top performers", "Dealer meets, sales kick-offs and launches"],
  },
  {
    key: "desk",
    tone: "bg-[#b3160b] text-white",
    sub: "text-white/75",
    title: "A travel desk for your company",
    points: ["Flights, hotels and cabs for staff trips", "One team that knows your company's rules", "Ask on WhatsApp, get it booked"],
  },
];

const STEPS = [
  { n: "01", title: "Send the brief", detail: "Headcount, month, place, budget. Two minutes, no login." },
  { n: "02", title: "Talk it through", detail: "YaadiGo's team calls or WhatsApps you to fill in the rest." },
  { n: "03", title: "Pick an option", detail: "You get options with prices to compare and share with your boss." },
  { n: "04", title: "We book it", detail: "Confirm, and the team handles the bookings from there." },
];

export default async function CorporatePage({ searchParams }) {
  const params = (await searchParams) ?? {};
  const wanted = MODES.find((m) => m.key === params.for)?.key ?? "offsite";
  const whatsapp = quickEnquiryHref("Hi YaadiGo, I'd like to plan a trip for my company.");

  return (
    <>
      <Reveal />
      <header className="sticky top-0 z-50 border-b border-[#00390a]/10 bg-[#f7f5ef]/90 backdrop-blur-xl">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-2.5 sm:px-6">
          <Link href="/" className="flex items-center gap-2.5" aria-label="YaadiGo for companies">
            <BrandLogo height={34} />
            <span className="hidden rounded-full bg-[#00390a] px-2.5 py-1 text-[10px] font-extrabold uppercase tracking-widest text-[#ffb21f] sm:inline">
              For companies
            </span>
          </Link>
          <nav className="hidden items-center gap-6 text-[13.5px] font-semibold text-[#00390a]/70 md:flex">
            <a href="#what" className="hover:text-[#00390a]">
              What we do
            </a>
            <a href="#how" className="hover:text-[#00390a]">
              How it works
            </a>
            <a href={SITE_URL} className="hover:text-[#00390a]">
              Leisure trips
            </a>
          </nav>
          <a href="#brief" className="tap rounded-full bg-[#b3160b] px-4 py-2.5 text-[13px] font-extrabold text-white">
            Send a brief
          </a>
        </div>
      </header>

      <main className="overflow-x-clip bg-[#f7f5ef]">
        <section className="relative px-4 pb-14 pt-10 sm:px-6 lg:pb-20 lg:pt-16">
          <div aria-hidden="true" className="pointer-events-none absolute -right-24 top-10 h-72 w-72 rounded-full bg-[#ffb21f]/35 blur-3xl" />
          <div aria-hidden="true" className="pointer-events-none absolute -left-24 top-80 h-64 w-64 rounded-full bg-[#0b6b25]/15 blur-3xl" />
          <div className="relative mx-auto grid max-w-6xl items-start gap-10 lg:grid-cols-[1fr_minmax(0,460px)]">
            <div className="lg:pt-6">
              <p className="text-[12px] font-extrabold uppercase tracking-widest text-[#0b6b25]">For HR, admin and founders</p>
              <Editable
                id="corporate.v2.heading"
                as="h1"
                className="mt-3 font-display text-[44px] font-extrabold leading-[0.95] tracking-tight text-[#00390a] sm:text-[64px] lg:text-[76px]"
              >
                Your team&apos;s next trip, sorted in one brief.
              </Editable>
              <Editable id="corporate.v2.body" as="p" multiline className="mt-5 max-w-lg text-[17px] leading-relaxed text-[#4d5a51]">
                Offsites, group trips, conferences and everyday business travel. Tell us the headcount, month and budget. YaadiGo&apos;s team comes
                back with options and prices.
              </Editable>

              <div className="mt-7 flex flex-wrap gap-2.5">
                {MODES.map((m, i) => (
                  <Link
                    key={m.key}
                    href={`?for=${m.key}#brief`}
                    scroll={false}
                    className={`tap inline-flex items-center gap-1.5 rounded-full px-4 py-2.5 text-[14px] font-bold ring-1 ${
                      wanted === m.key ? "bg-[#00390a] text-[#ffb21f] ring-[#00390a]" : "bg-white text-[#00390a] ring-[#00390a]/15"
                    } ${i === 0 ? "-rotate-1" : i === 2 ? "rotate-1" : ""}`}
                  >
                    {m.tab}
                  </Link>
                ))}
              </div>

              {whatsapp && (
                <a href={whatsapp} className="mt-6 inline-flex items-center gap-2 text-[14px] font-bold text-[#0b6b25]">
                  <WhatsAppIcon size={18} /> Rather talk? WhatsApp the team
                </a>
              )}
            </div>

            <CorporateBrief key={wanted} initialMode={wanted} />
          </div>
        </section>

        <section id="what" className="scroll-mt-20 px-4 py-12 sm:px-6 lg:py-16">
          <div className="mx-auto max-w-6xl">
            <p className="text-[12px] font-extrabold uppercase tracking-widest text-[#0b6b25]">What we do</p>
            <h2 className="mt-1 font-display text-[34px] font-extrabold leading-tight text-[#00390a] sm:text-[44px]">Three ways to travel as a company.</h2>
            <div className="mt-7 grid gap-4 md:grid-cols-3">
              {OFFERS.map((o, i) => (
                <div key={o.key} className={`reveal flex flex-col rounded-[28px] p-6 ${o.tone} ${i === 1 ? "md:-translate-y-3" : ""}`}>
                  <h3 className="font-display text-[24px] font-extrabold leading-tight">{o.title}</h3>
                  <ul className={`mt-4 flex-1 space-y-2 text-[15px] ${o.sub}`}>
                    {o.points.map((p) => (
                      <li key={p} className="flex gap-2">
                        <span aria-hidden="true">•</span>
                        {p}
                      </li>
                    ))}
                  </ul>
                  <Link
                    href={`?for=${o.key}#brief`}
                    scroll={false}
                    className="tap mt-6 inline-flex items-center gap-1 text-[14px] font-extrabold underline-offset-4 hover:underline"
                  >
                    Start this brief <ChevronIcon size={14} />
                  </Link>
                </div>
              ))}
            </div>
          </div>
        </section>

        <section id="how" className="scroll-mt-20 px-4 py-12 sm:px-6 lg:py-16">
          <div className="mx-auto max-w-6xl rounded-[32px] bg-[#00390a] p-6 text-white sm:p-10">
            <p className="text-[12px] font-extrabold uppercase tracking-widest text-[#ffb21f]">How it works</p>
            <h2 className="mt-1 font-display text-[32px] font-extrabold leading-tight sm:text-[42px]">From brief to booked.</h2>
            <ol className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {STEPS.map((s) => (
                <li key={s.n} className="rounded-[22px] bg-white/[0.07] p-5 ring-1 ring-white/10">
                  <span className="font-display text-[28px] font-extrabold text-[#ffb21f]">{s.n}</span>
                  <h3 className="mt-2 text-[17px] font-bold">{s.title}</h3>
                  <p className="mt-1 text-[14px] leading-relaxed text-white/70">{s.detail}</p>
                </li>
              ))}
            </ol>
          </div>
        </section>

        {(CLIENTS.length > 0 || QUOTES.length > 0) && (
          <section className="px-4 py-12 sm:px-6">
            <div className="mx-auto max-w-6xl">
              <p className="text-[12px] font-extrabold uppercase tracking-widest text-[#0b6b25]">Teams who travelled with us</p>
              {CLIENTS.length > 0 && (
                <div className="mt-5 flex flex-wrap items-center gap-6">
                  {CLIENTS.map((c) => (
                    // eslint-disable-next-line @next/next/no-img-element -- client logos, added by hand
                    <img key={c.name} src={c.logo} alt={c.name} className="h-10 w-auto opacity-80" />
                  ))}
                </div>
              )}
              {QUOTES.length > 0 && (
                <div className="mt-6 grid gap-4 md:grid-cols-2">
                  {QUOTES.map((q) => (
                    <figure key={q.name} className="rounded-[24px] bg-white p-6 ring-1 ring-[#00390a]/10">
                      <blockquote className="text-[16px] leading-relaxed text-[#00390a]">{q.quote}</blockquote>
                      <figcaption className="mt-3 text-[13px] font-semibold text-[#4d5a51]">
                        {q.name}, {q.role}, {q.company}
                      </figcaption>
                    </figure>
                  ))}
                </div>
              )}
            </div>
          </section>
        )}

        <section className="px-4 pb-16 pt-4 sm:px-6">
          <div className="mx-auto flex max-w-6xl flex-col items-start justify-between gap-5 rounded-[32px] bg-[#ffb21f] p-7 sm:flex-row sm:items-center sm:p-10">
            <h2 className="font-display text-[28px] font-extrabold leading-tight text-[#00390a] sm:text-[36px]">Got a date in mind? Send the brief.</h2>
            <a href="#brief" className="tap shrink-0 rounded-2xl bg-[#00390a] px-6 py-4 text-[15px] font-extrabold text-[#ffb21f]">
              Plan our trip
            </a>
          </div>
        </section>
      </main>
      <SiteFooter />
    </>
  );
}
