import Link from "next/link";
import { getNavigation } from "@/lib/cms/navigation";
import { getTrips } from "@/lib/cms/catalogue";
import { getSiteSettings } from "@/lib/cms/site-settings";
import { addressLines, contactFrom, socialLinks } from "@/lib/site-settings-shared";
import { GOOGLE_PROFILE_URL, HOURS, HOURS_LABEL, OFFICES, officeLines } from "@/lib/site";
import { ORG_LEGAL_NAME } from "@/lib/site";
import { ChevronIcon, SparkleIcon, WhatsAppIcon, ChatIcon } from "./icons";
import { SocialLinks } from "./social-icons";
import NeuralField from "./neural-field";
import DeskStatus from "./desk-status";

const linkClass = "link-underline text-[14px] font-medium text-ink-text-muted transition-colors hover:text-ink-text";
const headClass = "flex items-baseline gap-2 font-mono text-[10px] uppercase tracking-[0.16em] text-ink-text-faint";

function FooterLink({ href, label, external }) {
  return external ? (
    <a href={href} className={linkClass}>
      {label}
    </a>
  ) : (
    <Link href={href} className={linkClass}>
      {label}
    </Link>
  );
}

/**
 * The footer: one more chance to start a trip, then every way into the site.
 *
 * "Popular trips" is built from the live catalogue, so the footer links to
 * real trip pages (good for Google too) and an unpublished trip drops out by
 * itself. The other columns are the editable menu (Admin → Pages → Menu).
 * Business details, socials and the "Recognised by" logos come from Site
 * settings; anything not filled in there is left out rather than invented.
 */
export default async function SiteFooter() {
  const [{ footer }, trips, settings] = await Promise.all([getNavigation(), getTrips(), getSiteSettings()]);
  const contact = contactFrom(settings);
  const address = addressLines(settings);
  const socials = socialLinks(settings);
  const logos = settings.logos.filter((l) => l.on && l.image && l.proof);
  const { cin, gstin, hours } = settings.business;
  const whatsapp = contact.whatsapp
    ? `https://wa.me/${contact.whatsapp}?text=${encodeURIComponent("Hi YaadiGo, I'd like help planning a trip.")}`
    : null;
  const popular = trips.slice(0, 7);

  return (
    <footer className="relative overflow-hidden bg-ink">
      <NeuralField density={0.55} linkDistance={170} />

      <div className="relative mx-auto max-w-6xl px-6 pt-16 sm:px-10 sm:pt-20">
        <div data-reveal className="flex flex-col justify-between gap-7 border-b border-ink-line pb-12 lg:flex-row lg:items-end">
          <div>
            <DeskStatus />
            <h2 className="mt-4 max-w-xl font-display text-[30px] font-bold leading-[1.1] tracking-tight text-ink-text sm:text-[44px]">
              Tell us where you want to go.
            </h2>
            <p className="mt-3 max-w-md text-[14.5px] leading-relaxed text-ink-text-muted">
              Same-day first response in business hours. A person replies — the AI just does the drafting.
            </p>
            {socials.length > 0 && (
              <div className="mt-5 flex items-center gap-3">
                <span className="text-[13px] font-semibold text-ink-text-muted">Follow the trips</span>
                <SocialLinks
                  links={socials}
                  size={18}
                  linkClassName="flex h-9 w-9 items-center justify-center rounded-full border border-ink-line-strong text-ink-text transition-colors hover:border-[#ffb21f] hover:text-[#ffb21f]"
                />
              </div>
            )}
          </div>

          <div className="flex shrink-0 flex-col gap-2.5 sm:flex-row">
            <Link
              href="/plan"
              className="group flex items-center justify-center gap-2 rounded-xl bg-accent px-6 py-3.5 text-[14.5px] font-bold text-white transition-transform hover:scale-[1.03]"
            >
              <SparkleIcon size={16} /> Build an itinerary
              <ChevronIcon size={14} className="transition-transform group-hover:translate-x-1" />
            </Link>
            <a
              href={whatsapp ?? "/contact#enquire"}
              {...(whatsapp ? { target: "_blank", rel: "noopener noreferrer" } : {})}
              className="flex items-center justify-center gap-2 rounded-xl border border-ink-line-strong px-6 py-3.5 text-[14.5px] font-bold text-ink-text transition-colors hover:border-accent"
            >
              {whatsapp ? <WhatsAppIcon size={16} /> : <ChatIcon size={16} />}
              {whatsapp ? "WhatsApp" : "Quick enquiry"}
            </a>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-x-6 gap-y-10 py-12 md:grid-cols-3 lg:grid-cols-6">
          {popular.length > 0 && (
            <nav aria-label="Popular trips" data-reveal className="col-span-2 flex flex-col gap-4 md:col-span-1">
              <span className={headClass}>
                <span className="text-accent-bright">01</span>
                Popular trips
              </span>
              <div className="flex flex-col items-start gap-2.5">
                {popular.map((t) => (
                  <FooterLink key={t.slug} href={`/group-tours/${t.slug}`} label={t.title} />
                ))}
                <Link href="/group-tours" className="text-[13px] font-bold text-[#ffb21f]">
                  All trips →
                </Link>
              </div>
            </nav>
          )}

          {footer.map((column, i) => (
            <nav key={column.title} aria-label={column.title} data-reveal className="flex flex-col gap-4">
              <span className={headClass}>
                <span className="text-accent-bright">{String(i + 2).padStart(2, "0")}</span>
                {column.title}
              </span>
              <div className="flex flex-col items-start gap-2.5">
                {column.links.map((link) => (
                  <FooterLink key={link.href} {...link} />
                ))}
              </div>
            </nav>
          ))}

          <div data-reveal className="col-span-2 flex flex-col gap-4 md:col-span-1">
            <span className={headClass}>
              <span className="text-accent-bright">{String(footer.length + 2).padStart(2, "0")}</span>
              Reach us
            </span>
            <div className="flex flex-col items-start gap-2.5">
              {contact.phone && <a href={`tel:${contact.phoneHref}`} className={linkClass}>{contact.phone}</a>}
              {contact.phone2 && <a href={`tel:${contact.phone2Href}`} className={linkClass}>{contact.phone2}</a>}
              {contact.email && <a href={`mailto:${contact.email}`} className={linkClass}>{contact.email}</a>}
              {contact.corporateEmail && <a href={`mailto:${contact.corporateEmail}`} className={linkClass}>{contact.corporateEmail}</a>}
              {hours && <span className="text-[13px] text-ink-text-faint">{hours === HOURS ? HOURS_LABEL : hours}</span>}
              {OFFICES.map((o, i) => {
                // The registered office follows Site settings; the others are fixed.
                const lines = i === 0 ? address ?? officeLines(o) : officeLines(o);
                return (
                  <address key={o.label} className="text-[13px] not-italic leading-relaxed text-ink-text-faint">
                    <span className="block font-semibold text-ink-text-muted">{o.label}</span>
                    {lines.map((line) => (
                      <span key={line} className="block">{line}</span>
                    ))}
                  </address>
                );
              })}
              <a href={GOOGLE_PROFILE_URL} target="_blank" rel="noopener noreferrer" className={linkClass}>
                Google reviews and map
              </a>
            </div>
          </div>
        </div>

        {logos.length > 0 && (
          <div className="flex flex-wrap items-center gap-x-6 gap-y-3 border-t border-ink-line py-6">
            <span className={headClass}>Recognised by</span>
            {logos.map((l) => {
              // eslint-disable-next-line @next/next/no-img-element
              const img = <img src={l.image} alt={l.name} title={l.proof} loading="lazy" className="h-9 w-auto rounded bg-white/95 p-1" />;
              return l.link ? (
                <a key={l.name} href={l.link} target="_blank" rel="noopener noreferrer">{img}</a>
              ) : (
                <span key={l.name}>{img}</span>
              );
            })}
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 border-t border-ink-line py-6">
          <span className="font-mono text-[11px] text-ink-text-faint">
            © {new Date().getFullYear()} {ORG_LEGAL_NAME}
            {cin && <> · CIN {cin}</>}
            {gstin && <> · GSTIN {gstin}</>}
          </span>
          <div className="flex flex-wrap gap-5">
            {[
              ["/privacy", "Privacy"],
              ["/terms", "Terms"],
              ["/refunds", "Refunds"],
              ["/cookies", "Cookies"],
              ["/credits", "Photo credits"],
            ].map(([href, label]) => (
              <Link key={href} href={href} className="link-underline font-mono text-[11px] text-ink-text-faint transition-colors hover:text-ink-text">
                {label}
              </Link>
            ))}
          </div>
        </div>
      </div>

      <div aria-hidden="true" className="relative select-none overflow-hidden">
        <p className="-mb-[0.22em] translate-y-[0.06em] text-center font-display text-[22vw] font-bold leading-[0.8] tracking-tighter text-ink-text/[0.06]">
          YaadiGo
        </p>
      </div>
    </footer>
  );
}
