import "./globals.css";
import ConciergeProvider from "@/components/concierge/concierge-provider";
import PublicChrome from "@/components/public-chrome";
import AdminShell from "@/components/cms/admin-shell";
import ServiceWorkerRegister from "@/components/sw-register";
import { isAdmin } from "@/lib/cms/auth";
import { describeStorage } from "@/lib/cms/store";
import Script from "next/script";
import { SITE_URL, SITE_NAME, ORG_LEGAL_NAME } from "@/lib/site";
import { getSiteSettings } from "@/lib/cms/site-settings";
import { contactFrom, socialLinks } from "@/lib/site-settings-shared";

// Fonts are loaded via a standard Google Fonts <link> (fetched by the
// browser) rather than next/font/google, because next/font's build-time
// self-hosting needs to reach fonts.googleapis.com from the server during
// `next build`/`next dev`, which this sandbox's network policy blocks.
// Once this deploys somewhere with normal build-time internet access (e.g.
// Vercel), swap this for next/font/google — same family, self-hosted,
// no layout shift, no third-party request from the visitor's browser.

export const viewport = {
  width: "device-width",
  initialScale: 1,
  // Lets env(safe-area-inset-*) resolve on notched phones, which the bottom
  // bar and reel panels both depend on.
  viewportFit: "cover",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f7f5ef" },
    { media: "(prefers-color-scheme: dark)", color: "#06290f" },
  ],
};

const baseMetadata = {
  metadataBase: new URL(SITE_URL),
  title: {
    default: "YaadiGo — Group Tours & Customized Trips, India and Abroad",
    template: "%s | YaadiGo",
  },
  // Under 160 so it is not cut off mid-sentence in results. Leisure-first,
  // like the homepage — corporate has its own site and its own metadata
  // (docs/design/homepage-content-strategy.md).
  description:
    "Join a small-group departure on a fixed date, or get a private trip designed around your dates and budget. Every itinerary written down before you pay.",
  alternates: { canonical: "/" },
  openGraph: {
    type: "website",
    siteName: SITE_NAME,
    url: SITE_URL,
    title: "YaadiGo — Group Tours & Customized Trips, India and Abroad",
    description:
      "Small-group departures on fixed dates, or a private trip built around your dates and budget.",
  },
  twitter: {
    card: "summary_large_image",
    title: "YaadiGo — Group Tours & Customized Trips, India and Abroad",
    description:
      "Small-group departures on fixed dates, or a private trip built around your dates and budget.",
  },
};

/** Search engines get the verification codes and default description saved in admin. */
export async function generateMetadata() {
  const { seo } = await getSiteSettings();
  return {
    ...baseMetadata,
    ...(seo.defaultDescription ? { description: seo.defaultDescription } : {}),
    verification: {
      ...(seo.googleVerification ? { google: seo.googleVerification } : {}),
      ...(seo.bingVerification ? { other: { "msvalidate.01": seo.bingVerification } } : {}),
    },
  };
}

// Built from the saved site settings so the structured data never advertises
// a phone number or address the site itself doesn't show; unset fields are
// omitted.
function organizationSchema(settings) {
  const contact = contactFrom(settings);
  const b = settings.business;
  return {
    "@context": "https://schema.org",
    "@type": "TravelAgency",
    "@id": `${SITE_URL}/#organization`,
    name: SITE_NAME,
    legalName: ORG_LEGAL_NAME,
    url: SITE_URL,
    // Google wants a raster logo, at least 112 px.
    logo: `${SITE_URL}/brand/yaadigo-logo.png`,
    image: `${SITE_URL}/opengraph-image`,
    ...(contact.email ? { email: contact.email } : {}),
    ...(contact.phoneHref ? { telephone: contact.phoneHref } : {}),
    ...(b.street || b.locality
      ? {
          address: {
            "@type": "PostalAddress",
            ...(b.street ? { streetAddress: b.street } : {}),
            ...(b.locality ? { addressLocality: b.locality } : {}),
            ...(b.region ? { addressRegion: b.region } : {}),
            ...(b.postalCode ? { postalCode: b.postalCode } : {}),
            addressCountry: "IN",
          },
        }
      : {}),
    ...(b.gstin ? { taxID: b.gstin } : {}),
    areaServed: "IN",
    sameAs: socialLinks(settings).map((s) => s.url),
  };
}

const websiteSchema = {
  "@context": "https://schema.org",
  "@type": "WebSite",
  "@id": `${SITE_URL}/#website`,
  url: SITE_URL,
  name: SITE_NAME,
  publisher: { "@id": `${SITE_URL}/#organization` },
};

export default async function RootLayout({ children }) {
  // Gated on the server: a visitor never receives the admin bundle and
  // never learns the admin exists.
  const admin = await isAdmin();
  const settings = await getSiteSettings();
  const contact = contactFrom(settings);
  const whatsappHref = contact.whatsapp
    ? `https://wa.me/${contact.whatsapp}?text=${encodeURIComponent("Hi YaadiGo, I'd like help planning a trip.")}`
    : "/contact#enquire";
  const { ga4Id, metaPixelId } = settings.seo;

  return (
    <html lang="en" className="h-full antialiased">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        {/* eslint-disable-next-line @next/next/no-page-custom-font -- this
            rule targets the Pages Router's per-page _document.js; here it's
            in the App Router's ROOT layout, so it already applies site-wide */}
        <link
          href="https://fonts.googleapis.com/css2?family=Bricolage+Grotesque:opsz,wght@12..96,500..800&family=Plus+Jakarta+Sans:wght@400..800&family=JetBrains+Mono:wght@400;500;600&family=Public+Sans:wght@400..800&display=swap"
          rel="stylesheet"
        />
        {/* Without JavaScript the Reveal observer never runs, and every
            [data-reveal] element — most headings, photos and copy — would
            stay at its hidden pre-reveal state for good. Show them all. */}
        <noscript
          dangerouslySetInnerHTML={{
            __html: `<style>[data-reveal]{opacity:1!important;transform:none!important}</style>`,
          }}
        />
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify([organizationSchema(settings), websiteSchema]) }}
        />
      </head>
      <body className="min-h-full flex flex-col bg-paper text-ink font-body">
        {/* The concierge wraps the app so it survives navigation: the
            conversation is held in the provider, and the panel stays open
            while you move between pages. */}
        <ConciergeProvider>
          {children}
          {/* Customer-facing furniture: bottom tabs, WhatsApp, Yaadi.
              Excludes itself on /admin, where the CRM has its own tab bar and
              a customer enquiry button makes no sense. */}
          <PublicChrome whatsappHref={whatsappHref} />
          {admin && <AdminShell storage={describeStorage()} />}
          <ServiceWorkerRegister />
          {/* Tracking loads only once an ID is saved in Site settings, and
              not for a signed-in admin, so staff clicks don't count as visits. */}
          {ga4Id && !admin && (
            <>
              <Script src={`https://www.googletagmanager.com/gtag/js?id=${ga4Id}`} strategy="afterInteractive" />
              <Script id="ga4" strategy="afterInteractive">
                {`window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments);}gtag('js',new Date());gtag('config','${ga4Id}');`}
              </Script>
            </>
          )}
          {metaPixelId && !admin && (
            <Script id="meta-pixel" strategy="afterInteractive">
              {`!function(f,b,e,v,n,t,s){if(f.fbq)return;n=f.fbq=function(){n.callMethod?n.callMethod.apply(n,arguments):n.queue.push(arguments)};if(!f._fbq)f._fbq=n;n.push=n;n.loaded=!0;n.version='2.0';n.queue=[];t=b.createElement(e);t.async=!0;t.src=v;s=b.getElementsByTagName(e)[0];s.parentNode.insertBefore(t,s)}(window,document,'script','https://connect.facebook.net/en_US/fbevents.js');fbq('init','${metaPixelId}');fbq('track','PageView');`}
            </Script>
          )}
        </ConciergeProvider>
      </body>
    </html>
  );
}
